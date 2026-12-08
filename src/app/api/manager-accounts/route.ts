import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

  const key =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error('Server authentication is not configured.');
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

function respond(data: object, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

async function authorizeManager(request: NextRequest) {
  const admin = getAdminClient();

  const authorization =
    request.headers.get('authorization') || '';

  if (!authorization.startsWith('Bearer ')) {
    return null;
  }

  const token = authorization.slice(7).trim();

  if (!token) return null;

  const { data, error } =
    await admin.auth.getUser(token);

  if (error || !data.user) {
    return null;
  }

  const { data: roleData, error: roleError } =
    await admin
      .from('user_roles')
      .select('role')
      .eq('user_id', data.user.id)
      .maybeSingle();

  if (roleError || roleData?.role !== 'manager') {
    return null;
  }

  return {
    admin,
    user: data.user,
  };
}

// List existing manager accounts
export async function GET(request: NextRequest) {
  try {
    const authorized = await authorizeManager(request);

    if (!authorized) {
      return respond(
        { error: 'Manager authorization required.' },
        403
      );
    }

    const { admin, user } = authorized;

    const { data: roles, error } = await admin
      .from('user_roles')
      .select('user_id, role, created_at')
      .eq('role', 'manager')
      .order('created_at', { ascending: true });

    if (error) throw error;

    const accounts = await Promise.all(
      (roles || []).map(async (role) => {
        const { data, error } =
          await admin.auth.admin.getUserById(role.user_id);

        if (error || !data.user) {
          throw new Error('Unable to retrieve manager account.');
        }

        const account = data.user;

        return {
          id: account.id,
          email: account.email || '',
          role: role.role,
          created_at: role.created_at,
          last_sign_in_at: account.last_sign_in_at || null,
          status: account.email_confirmed_at
            ? 'Active'
            : 'Invited',
          is_current_user: account.id === user.id,
        };
      })
    );

    return respond({ accounts });
  } catch (error) {
    console.error('Manager accounts lookup failed:', error);

    return respond(
      { error: 'Unable to load manager accounts.' },
      500
    );
  }
}

// Invite a new manager
export async function POST(request: NextRequest) {
  try {
    const authorized = await authorizeManager(request);

    if (!authorized) {
      return respond(
        { error: 'Manager authorization required.' },
        403
      );
    }

    const { admin } = authorized;

    const body = await request.json();

    const email =
      typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : '';

    // Restrict invitations to University of Hawaii emails
    if (!/^[^\s@]+@hawaii\.edu$/i.test(email)) {
      return respond(
        {
          error:
            'Please enter a valid @hawaii.edu email address.',
        },
        400
      );
    }

    const siteUrl = process.env.APP_SITE_URL;

    if (!siteUrl) {
      return respond(
        { error: 'Application URL is not configured.' },
        500
      );
    }

    const redirectTo = new URL(
      '/admin/set-password',
      siteUrl
    ).toString();

    // Create the invited authentication account
    const { data, error } =
      await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo,
      });

    if (error || !data.user) {
      return respond(
        {
          error:
            'Unable to invite this email. The account may already exist.',
        },
        400
      );
    }

    // Assign manager permissions on the server
    const { error: roleError } = await admin
      .from('user_roles')
      .insert({
        user_id: data.user.id,
        role: 'manager',
      });

    if (roleError) {
      // Roll back the newly created account
      const { error: rollbackError } =
        await admin.auth.admin.deleteUser(data.user.id);

      console.error('Manager role assignment failed:', roleError);

      if (rollbackError) {
        console.error(
          'Invitation rollback failed:',
          rollbackError
        );
      }

      return respond(
        {
          error:
            'Unable to assign manager permissions. Contact the system administrator.',
        },
        500
      );
    }

    return respond(
      {
        success: true,
        message: `Invitation sent to ${email}.`,
      },
      201
    );
  } catch (error) {
    console.error('Manager invitation failed:', error);

    return respond(
      { error: 'Unable to send manager invitation.' },
      500
    );
  }
}
