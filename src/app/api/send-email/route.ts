import { NextResponse } from 'next/server';
import { Resend } from 'resend';

interface EmailPackage {
  tracking_number?: string;
  internal_tracking_number?: string;
  carrier?: string;
  notes?: string;
  building?: string;
  room_number?: string;
  found_building?: string;
  found_location?: string;
  stored_location?: string;
  received_by?: string;
  review_status?: string;
  photo_url?: string | null;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function detail(label: string, value: unknown) {
  if (!value) return '';

  return `
    <div style="padding:8px 0;border-bottom:1px solid #e5e7eb;">
      <strong>${escapeHtml(label)}:</strong>
      ${escapeHtml(value)}
    </div>
  `;
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.RESEND_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Missing RESEND_API_KEY' },
        { status: 500 }
      );
    }

    const resend = new Resend(apiKey);
    const body = await request.json();

    const {
      type,
      recipient_email,
      recipient_name,
      signed_by,
      recipient_position,
      timestamp,
      received_by,
    } = body;

    const packages: EmailPackage[] = Array.isArray(body.packages)
      ? body.packages
      : [];

    const isIntake = type === 'intake';
    const isDelivery = type === 'delivery';
    const isUnattended = type === 'unattended_intake';

    if (!isIntake && !isDelivery && !isUnattended) {
      return NextResponse.json(
        { error: 'Invalid notification type' },
        { status: 400 }
      );
    }

    if (packages.length === 0) {
      return NextResponse.json(
        { error: 'No packages provided' },
        { status: 400 }
      );
    }

    // Determine who receives the email.
    const mailroomEmails = (
      process.env.MAILROOM_NOTIFICATION_EMAILS || ''
    )
      .split(',')
      .map((email) => email.trim())
      .filter(Boolean);

    const recipients = isUnattended
      ? [...new Set(mailroomEmails)]
      : recipient_email
        ? [recipient_email]
        : [];

    if (recipients.length === 0) {
      return NextResponse.json(
        {
          error: isUnattended
            ? 'Missing mailroom notification email'
            : 'No recipient email provided',
        },
        { status: 400 }
      );
    }

    const formattedTime = new Date(
      timestamp || Date.now()
    ).toLocaleString('en-US', {
      timeZone: 'Pacific/Honolulu',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const firstPackage = packages[0];

    const trackingReference =
      firstPackage.internal_tracking_number ||
      firstPackage.tracking_number ||
      'New Package';

    const subject = isUnattended
      ? `Unattended Mail Report - ${trackingReference}`
      : isIntake
        ? `Package Arrived at Mailroom (${trackingReference})`
        : `Package Delivered (${packages.length} item${
            packages.length === 1 ? '' : 's'
          })`;

    const heading = isUnattended
      ? 'Unattended Mail Report'
      : isIntake
        ? 'Package Received at Mailroom'
        : 'Package Delivery Confirmation';

    const messageHtml = isUnattended
      ? `
        <p>Aloha Mailroom Staff,</p>
        <p>
          Security has reported unattended mail at
          <strong>${escapeHtml(formattedTime)}</strong>.
          Please review the following information.
        </p>
      `
      : isIntake
        ? `
          <p>
            Aloha ${escapeHtml(recipient_name || 'Recipient')},
            your package was received at the mailroom at
            <strong>${escapeHtml(formattedTime)}</strong>.
          </p>
        `
        : `
          <p>
            Aloha ${escapeHtml(recipient_name || 'Recipient')},
            your package was received and signed by
            <strong>
              ${escapeHtml(signed_by || recipient_name || 'Recipient')}
            </strong>
            ${
              recipient_position
                ? `(${escapeHtml(recipient_position)})`
                : ''
            }
            at <strong>${escapeHtml(formattedTime)}</strong>.
          </p>
        `;

    const packageListHtml = packages
      .map((pkg) => {
        const photoUrl =
          typeof pkg.photo_url === 'string' &&
          pkg.photo_url.startsWith('https://')
            ? pkg.photo_url
            : null;

        return `
          <div style="
            background:#f8fafc;
            border:1px solid #e2e8f0;
            border-radius:10px;
            padding:18px;
            margin:16px 0;
          ">
            ${detail(
              'Internal Tracking Number',
              pkg.internal_tracking_number
            )}

            ${detail(
              'Carrier Tracking Number',
              pkg.tracking_number
            )}

            ${detail('Carrier', pkg.carrier || 'Unknown')}

            ${
              isUnattended
                ? `
                  ${detail(
                    'Reported By',
                    pkg.received_by || received_by || 'Security Guard'
                  )}
                  ${detail('Building Found', pkg.found_building)}
                  ${detail('Exact Location Found', pkg.found_location)}
                  ${detail('Stored At', pkg.stored_location)}
                  ${detail('Recipient', recipient_name || 'Unknown')}
                  ${detail(
                    'Review Status',
                    pkg.review_status || 'Awaiting Review'
                  )}
                `
                : ''
            }

            ${detail('Destination Building', pkg.building)}
            ${detail('Destination Room', pkg.room_number)}
            ${detail('Notes', pkg.notes)}

            ${
              photoUrl
                ? `
                  <div style="margin-top:15px;">
                    <img
                      src="${escapeHtml(photoUrl)}"
                      alt="Package Photo"
                      style="
                        max-width:280px;
                        width:100%;
                        border-radius:8px;
                        border:1px solid #ddd;
                      "
                    />
                  </div>
                `
                : ''
            }
          </div>
        `;
      })
      .join('');

    const appUrl = process.env.MAILROOM_APP_URL || '';

    const reviewButton =
      isUnattended && appUrl.startsWith('https://')
        ? `
          <div style="margin-top:24px;text-align:center;">
            <a
              href="${escapeHtml(appUrl.replace(/\/$/, ''))}/admin"
              style="
                display:inline-block;
                background:#1d4ed8;
                color:white;
                text-decoration:none;
                padding:14px 24px;
                border-radius:8px;
                font-weight:bold;
              "
            >
              Open Manager Console
            </a>
          </div>
        `
        : '';

    const { data, error } = await resend.emails.send({
      from:
        process.env.MAILROOM_FROM_EMAIL ||
        'Mailroom <onboarding@resend.dev>',
      to: recipients,
      subject,
      html: `
        <div style="
          font-family:Arial,sans-serif;
          line-height:1.6;
          color:#1f2937;
          max-width:600px;
          margin:auto;
          padding:24px;
        ">
          <div style="
            background:#1e3a5f;
            color:white;
            padding:20px;
            border-radius:10px;
          ">
            <h2 style="margin:0;">
              ${heading}
            </h2>
            <p style="margin:5px 0 0;">
              Campus Mailroom System
            </p>
          </div>

          ${
            isUnattended
              ? `
                <div style="
                  background:#fef3c7;
                  color:#92400e;
                  padding:12px;
                  border-radius:8px;
                  margin-top:18px;
                  font-weight:bold;
                ">
                  Action Required: Awaiting Review
                </div>
              `
              : ''
          }

          ${messageHtml}
          ${packageListHtml}
          ${reviewButton}

          <hr style="
            border:0;
            border-top:1px solid #e5e7eb;
            margin-top:30px;
          "/>

          <p style="font-size:12px;color:#6b7280;">
            This is an automatically generated notification
            from the Campus Mailroom System.
          </p>
        </div>
      `,
    });

    if (error) {
      console.error('Resend error:', error);

      return NextResponse.json(
        { error: error.message },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      data,
    });

  } catch (error: unknown) {
    console.error('Email error:', error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to send email',
      },
      { status: 500 }
    );
  }
}
