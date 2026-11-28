exports.handler = async (event) => {
  const query = event.queryStringParameters || {};
  const proto = event.headers['x-forwarded-proto'] || 'https';
  const origin = `${proto}://${event.headers.host}`;

  const claimedId = query['openid.claimed_id'] || '';
  const match = claimedId.match(/(\d{17})$/);
  const steamid = match ? match.at(0) : '';

  if (!steamid) {
    return {
      statusCode: 302,
      headers: { Location: `${origin}/?error=no_steamid` }
    };
  }

  let name = 'Игрок Steam';
  let avatar = '';

  if (process.env.STEAM_API_KEY) {
    try {
      const profileRes = await fetch(
        `https://steampowered.com{process.env.STEAM_API_KEY}&steamids=${steamid}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const profileData = await profileRes.json();
      const player = profileData?.response?.players?.at(0);
      if (player) {
        name = player.personaname;
        avatar = player.avatarfull;
      }
    } catch (_) {}
  }

  const redirectParams = new URLSearchParams({ steamid, name, avatar });
  return {
    statusCode: 302,
    headers: { Location: `${origin}/?${redirectParams.toString()}` }
  };
};
