import { NextResponse } from 'next/server';

export function GET() {
  const teamId = (process.env.APPLE_TEAM_ID || 'TEAM_ID').trim();
  const body = {
    applinks: {
      apps: [],
      details: [
        {
          appID: `${teamId}.ninja.habib.chaos`,
          paths: ['/room/*', '/room/join', '/room/join*'],
        },
      ],
    },
  };

  return NextResponse.json(body, {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
