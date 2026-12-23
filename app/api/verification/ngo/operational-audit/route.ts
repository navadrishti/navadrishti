import { NextRequest, NextResponse } from 'next/server';
import { getTokenClaims } from '@/lib/auth';
import { authErrorResponse } from '@/lib/server-auth';
import {
  getOperationalAuditState,
  saveOperationalAuditDocuments,
} from '@/lib/ngo-verification/operational-audit';

export async function GET(req: NextRequest) {
  try {
    const claims = await getTokenClaims(req);
    if (!claims?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return await getOperationalAuditState(claims.id);
  } catch (error) {
    const auth = authErrorResponse(error);
    if (auth) return auth;
    console.error('GET operational-audit error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const claims = await getTokenClaims(req);
    if (!claims?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const body = await req.json();
    return await saveOperationalAuditDocuments(claims.id, {
      documents: body?.documents,
      applicabilityFlags: body?.applicabilityFlags,
    });
  } catch (error) {
    const auth = authErrorResponse(error);
    if (auth) return auth;
    console.error('POST operational-audit error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
