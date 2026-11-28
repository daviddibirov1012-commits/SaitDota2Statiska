exports.handler = async (event) => {
  const query = event.queryStringParameters || {};
  const proto = event.headers['x-forwarded-proto'] || 'https';
  const origin = `${proto}://${event.headers.host}`;

  const verifyParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    verifyParams.append(key, value);
  }
  verifyParams.set('openid.mode', 'check_authentication');

  const verifyRes = await fetch('https://steamcommunity.com/openid/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: verifyParams.toString()
  });

  const verifyText = await verifyRes.text();
  if (!verifyText.includes('is_valid:true')) {
    return { statusCode: 302, headers: { Location: `${origin}/?error=auth_failed` } };
  }

  const claimedId = query['openid.claimed_id'] || '';
  const match = claimedId.match(/(\d{17})$/);
  if (!match) {
    return { statusCode: 302, headers: { Location: `${origin}/?error=no_steamid` } };
  }

  const steamid = match[1];
  let name = 'Игрок Steam';
  let avatar = '';

  if (process.env.STEAM_API_KEY) {
    const profileRes = await fetch(
      `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${process.env.STEAM_API_KEY}&steamids=${steamid}`
    );
    const profileData = await profileRes.json();
    const player = profileData?.response?.players?.[0];
    if (player) {
      name = player.personaname;
      avatar = player.avatarfull;
    }
  }

  const redirectParams = new URLSearchParams({ steamid, name, avatar });
  return {
    statusCode: 302,
    headers: { Location: `${origin}/?${redirectParams.toString()}` }
  };
};
