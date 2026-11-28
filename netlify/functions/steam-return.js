exports.handler = async (event) => {
  const query = event.queryStringParameters || {};
  const proto = event.headers['x-forwarded-proto'] || 'https';
  const origin = `${proto}://${event.headers.host}`;

  const verifyParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    verifyParams.append(key, value);
  }
  verifyParams.set('openid.mode', 'check_authentication');

  try {
    const verifyRes = await fetch('https://steamcommunity.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: verifyParams.toString(),
      signal: AbortSignal.timeout(8000)
    });

    const verifyText = await verifyRes.text();
    if (!verifyText.includes('is_valid:true')) {
      return { statusCode: 302, headers: { Location: `${origin}/?error=auth_failed` } };
    }
  } catch (err) {
    return { statusCode: 302, headers: { Location: `${origin}/?error=steam_timeout` } };
  }

  const claimedId = query['openid.claimed_id'] || '';
  const match = claimedId.match(/(\d{17})$/);
  if (!match || !match.at(0)) {
    return { statusCode: 302, headers: { Location: `${origin}/?error=no_steamid` } };
  }

  const steamid = match.at(0);
  let name = 'Игрок Steam';
  let avatar = '';

  if (process.env.STEAM_API_KEY) {
    try {
      const profileRes = await fetch(
        `https://steampowered.com{process.env.STEAM_API_KEY}&steamids=${steamid}`,
        { signal: AbortSignal.timeout(5000) }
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
