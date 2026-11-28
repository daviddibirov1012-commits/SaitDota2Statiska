exports.handler = async (event) => {
  const query = event.queryStringParameters || {};
  const claimedId = query['openid.claimed_id'] || '';
  const match = claimedId.match(/(\d{17})$/);
  const steamid = match ? match.at(0) : '';

  if (!steamid) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
      body: `<script>alert('Не удалось получить SteamID от Steam'); window.location.href='/';</script>`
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

  const userData = JSON.stringify({ steamid, name, avatar });

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
    body: `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Вход выполнен...</title></head>
<body style="background:#020617;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;">
  <div>Сохранение сессии Steam...</div>
  <script>
    localStorage.setItem('steam_user_v3', ${JSON.stringify(userData)});
    window.location.replace('/');
  </script>
</body>
</html>`
  };
};
