exports.handler = async (event) => {
  if (event.httpMethod === 'GET') {
    const steamid = event.queryStringParameters?.steamid;
    if (!steamid) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Не указан SteamID' }) };
    }

    let games = [];
    let replays = [];

    // 1. Загружаем игры из Steam API с защитой от зависания
    if (process.env.STEAM_API_KEY) {
      try {
        const gamesUrl = `https://steampowered.com{process.env.STEAM_API_KEY}&steamid=${steamid}&include_appinfo=1&include_played_free_games=1&format=json`;
        const gamesRes = await fetch(gamesUrl, { signal: AbortSignal.timeout(6000) });
        if (gamesRes.ok) {
          const gamesJson = await gamesRes.json();
          const rawGames = gamesJson?.response?.games || [];
          games = rawGames
            .sort((a, b) => b.playtime_forever - a.playtime_forever)
            .slice(0, 12)
            .map((g) => ({
              appid: g.appid,
              name: g.name,
              hours: Math.round((g.playtime_forever / 60) * 10) / 10,
              icon: `https://steampowered.com{g.appid}/${g.img_icon_url}.jpg`
            }));
        }
      } catch (_) {}
    }

    // 2. Загружаем последние матчи Dota 2 из OpenDota (работает всегда)
    try {
      const accountId = (BigInt(steamid) - 76561197960265728n).toString();
      const matchesRes = await fetch(`https://opendota.com{accountId}/recentMatches`, {
        signal: AbortSignal.timeout(6000)
      });
      if (matchesRes.ok) {
        const matches = await matchesRes.json();
        if (Array.isArray(matches)) {
          replays = matches.slice(0, 6).map((m) => ({
            id: `dota_${m.match_id}`,
            game: 'Dota 2',
            title: `Матч #${m.match_id}`,
            result: (m.player_slot < 128) === m.radiant_win ? 'Победа' : 'Поражение',
            stats: `K/D/A: ${m.kills}/${m.deaths}/${m.assists} | GPM: ${m.gold_per_min} | XPM: ${m.xp_per_min} | Длительность: ${Math.round(m.duration / 60)} мин.`
          }));
        }
      }
    } catch (_) {}

    // 3. Добавляем карточки других игр, если список загрузился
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
  }

  // ИИ-разбор реплея через GitHub Models (POST-запрос)
  if (event.httpMethod === 'POST') {
    const { game, title, result, stats, userNotes } = JSON.parse(event.body || '{}');
    const token = (process.env.GITHUB_TOKEN || '').trim();

    if (!token) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Добавьте GITHUB_TOKEN в настройки Netlify.' })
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
      const aiRes = await fetch('https://azure.com', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7
        })
      });

      const aiData = await aiRes.json();

      if (!aiRes.ok) {
        return {
          statusCode: 200,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: `Ошибка GitHub Models (${aiRes.status}): ${aiData?.error?.message || JSON.stringify(aiData)}` })
        };
      }

      const firstItem = aiData.choices && aiData.choices.at(0);
      const analysis = firstItem?.message?.content || 'Пустой ответ от нейросети.';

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
