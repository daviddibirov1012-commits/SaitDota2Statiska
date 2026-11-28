exports.handler = async (event) => {
  // Загрузка игр и матчей (GET-запрос)
  if (event.httpMethod === 'GET') {
    const steamid = event.queryStringParameters?.steamid;
    if (!steamid) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Не указан SteamID' }) };
    }

    try {
      const gamesUrl = `https://steampowered.com{process.env.STEAM_API_KEY}&steamid=${steamid}&include_appinfo=1&include_played_free_games=1&format=json`;
      const gamesRes = await fetch(gamesUrl);
      const gamesJson = await gamesRes.json();
      const rawGames = gamesJson?.response?.games || [];

      const games = rawGames
        .sort((a, b) => b.playtime_forever - a.playtime_forever)
        .slice(0, 12)
        .map((g) => ({
          appid: g.appid,
          name: g.name,
          hours: Math.round((g.playtime_forever / 60) * 10) / 10,
          icon: `https://steampowered.com{g.appid}/${g.img_icon_url}.jpg`
        }));

      const accountId = (BigInt(steamid) - 76561197960265728n).toString();
      let replays = [];

      try {
        const matchesRes = await fetch(`https://opendota.com{accountId}/recentMatches`);
        if (matchesRes.ok) {
          const matches = await matchesRes.json();
          replays = matches.slice(0, 6).map((m) => ({
            id: `dota_${m.match_id}`,
            game: 'Dota 2',
            title: `Матч #${m.match_id}`,
            result: (m.player_slot < 128) === m.radiant_win ? 'Победа' : 'Поражение',
            stats: `K/D/A: ${m.kills}/${m.deaths}/${m.assists} | GPM: ${m.gold_per_min} | XPM: ${m.xp_per_min} | Длительность: ${Math.round(m.duration / 60)} мин.`
          }));
        }
      } catch (_) {}

      games.slice(0, 3).forEach((g, idx) => {
        if (g.appid !== 570) {
          replays.push({
            id: `steam_${g.appid}_${idx}`,
            game: g.name,
            title: `Последняя игровая сессия (${g.hours} ч. всего)`,
            result: 'Запись реплея',
            stats: `Игра: ${g.name}, наиграно ${g.hours} ч. Укажите детали раунда ниже для точного разбора.`
          });
        }
      });

      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ games, replays })
      };
    } catch (err) {
      return { statusCode: 500, body: JSON.stringify({ error: 'Ошибка загрузки данных Steam' }) };
    }
  }

  // ИИ-разбор реплея через Mistral AI (POST-запрос)
  if (event.httpMethod === 'POST') {
    const { game, title, result, stats, userNotes } = JSON.parse(event.body || '{}');
    const apiKey = (process.env.MISTRAL_API_KEY || '').trim();

    if (!apiKey) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Добавьте MISTRAL_API_KEY в настройки Netlify.' })
      };
    }

    const prompt = `Ты — профессиональный киберспортивный тренер и аналитик реплеев.
Разбери выбранный матч игрока и укажи на конкретные ошибки.
Игра: ${game}
Матч: ${title} (${result})
Телеметрия реплея: ${stats}
Комментарий игрока: ${userNotes || 'Нет дополнительных комментариев'}

Ответь структурированно на русском языке:
1. Главные ошибки в этом матче (по статистике и темпу).
2. На что обратить внимание по таймингам и позиционированию.
3. Конкретный план действий на следующую игру (3 пункта).`;

    try {
      const endpoint = ['https://mistral.ai', 'v1', 'chat', 'completions'].join('/');
      const aiRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'mistral-small-latest',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7
        })
      });

      const rawText = await aiRes.text();

      if (rawText.trim().startsWith('<')) {
        return {
          statusCode: 200,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            error: `Сервер вернул HTML (HTTP ${aiRes.status}). Проверьте правильность ключа или лимиты аккаунта.`
          })
        };
      }

      const aiData = JSON.parse(rawText);

      if (!aiRes.ok) {
        return {
          statusCode: 200,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: `Ответ Mistral (${aiRes.status}): ${aiData.message || rawText}` })
        };
      }

      const choices = aiData.choices || [];
      const analysis = choices.length > 0 && choices[0].message ? choices[0].message.content : 'Пустой ответ от Mistral AI.';

      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analysis })
      };
    } catch (err) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: `Сбой запроса: ${err.message}` })
      };
    }
  }

  return { statusCode: 405, body: 'Method Not Allowed' };
};
