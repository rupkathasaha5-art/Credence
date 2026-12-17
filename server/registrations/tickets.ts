import { randomBytes } from 'node:crypto'
import nodemailer from 'nodemailer'
import QRCode from 'qrcode'
import type { Config } from '../config.js'
import type { EventRecord } from '../events/model.js'
import type { Delivery, Ticket } from '../../shared/registration.js'
import { Registration } from './model.js'

type Record = InstanceType<typeof Registration>
export type Mailer = (message: {
  to: string
  subject: string
  text: string
  attachments: { filename: string; content: Buffer; contentType: string }[]
}) => Promise<void>

export function ticketMailer(config: Config): Mailer | undefined {
  const {
    SMTP_HOST: host,
    SMTP_PORT: port = 587,
    SMTP_USER: user,
    SMTP_PASS: pass,
    MAIL_FROM: from,
  } = config
  if (!host || !user || !pass || !from) return
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  return async (message) => {
    await transport.sendMail({ ...message, from })
  }
}

export function confirmation() {
  const groups = randomBytes(12).toString('hex').toUpperCase().match(/.{4}/g)!
  return {
    confirmedAt: new Date(),
    ticketCode: 'CR-' + groups.join('-'),
    delivery: 'pending' as const,
  }
}

const leaseMs = 120000
async function deliver(
  record: Record,
  mailer: Mailer | undefined,
  message: Parameters<Mailer>[0],
): Promise<Delivery> {
  const now = new Date()
  const claim = await Registration.findOneAndUpdate(
    {
      _id: record._id,
      status: 'confirmed',
      $or: [
        { delivery: { $in: ['pending', 'failed', 'unconfigured'] } },
        { delivery: 'sending', sendingSince: { $lt: new Date(now.getTime() - leaseMs) } },
      ],
    },
    { $set: { delivery: 'sending', sendingSince: now } },
  )
  if (!claim) return (await Registration.findById(record._id))?.delivery ?? 'failed'
  let delivery: Delivery = 'unconfigured'
  if (mailer) {
    try {
      await mailer(message)
      delivery = 'sent'
    } catch {
      delivery = 'failed'
    }
  }
  await Registration.updateOne(
    { _id: record._id, sendingSince: now },
    { $set: { delivery }, $unset: { sendingSince: 1 } },
  )
  return delivery
}

// Only call after the seat transaction commits. PNG bytes live for this request only.
export async function ticket(
  event: EventRecord,
  record: Record,
  mailer?: Mailer,
  send = false,
): Promise<Omit<Ticket, 'statusKey'>> {
  const { ticketCode: code, name, email, type } = record
  if (!code || !record.delivery) throw new Error('Missing ticket')
  const date = event.startAt.toLocaleDateString('en-US', {
    timeZone: event.timeZone,
    dateStyle: 'full',
  })
  const time = event.startAt.toLocaleTimeString('en-US', {
    timeZone: event.timeZone,
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
  const png = await QRCode.toBuffer(code, { scale: 10, margin: 4, color: { dark: '#30263a' } })
  let delivery = record.delivery
  if (send) {
    delivery = await deliver(record, mailer, {
      to: email,
      subject: 'Your Credence attendee ticket',
      text: [
        'Your seat is confirmed.',
        event.name,
        date + ' · ' + time,
        event.venue,
        'Attendee: ' + name,
        'Ticket code: ' + code,
        'Show the attached QR or this code at check-in.',
      ].join('\n'),
      attachments: [{ filename: code + '.png', content: png, contentType: 'image/png' }],
    })
  } else if (
    delivery === 'sending' &&
    record.sendingSince &&
    Date.now() - record.sendingSince.getTime() > leaseMs
  )
    delivery = 'failed'
  return {
    status: 'confirmed',
    slug: event.slug,
    eventName: event.name,
    venue: event.venue,
    date,
    time,
    name,
    email,
    type,
    code,
    qr: 'data:image/png;base64,' + png.toString('base64'),
    delivery,
  }
}
