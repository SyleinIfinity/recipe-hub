// A configured local model may select a verified public fact. Only the server renders text.
export function localExplainer(model, transport = globalThis.fetch) {
  let busy = false,
    used = 0,
    resetAt = 0;
  return async function explain(recipe) {
    const facts = [];
    if (Number.isInteger(recipe.totalMinutes))
      facts.push(
        'Tổng thời gian theo tác giả là ' + recipe.totalMinutes + ' phút.',
      );
    const { ratingCount, averageRating } = recipe.ratingSummary;
    if (ratingCount > 0)
      facts.push(
        'Điểm trung bình ' +
          averageRating +
          '/5 từ ' +
          ratingCount +
          ' đánh giá đang hiển thị.',
      );
    const difficulty = { easy: 'dễ', medium: 'vừa', hard: 'khó' }[
      recipe.difficulty
    ];
    if (difficulty) facts.push('Tác giả xếp món ở mức ' + difficulty + '.');
    if (!facts.length) return null;
    if (!model || busy || facts.length < 2) return facts[0];
    if (Date.now() >= resetAt) {
      used = 0;
      resetAt = Date.now() + 60000;
    }
    if (used >= 8) return facts[0];
    busy = true;
    used++;
    try {
      const result = await transport('http://127.0.0.1:11434/api/generate', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(1800),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          format: {
            type: 'object',
            properties: {
              choice: {
                type: 'integer',
                minimum: 0,
                maximum: facts.length - 1,
              },
            },
            required: ['choice'],
            additionalProperties: false,
          },
          options: { num_predict: 32, temperature: 0 },
          prompt:
            'Chọn chỉ số (bắt đầu từ 0) của một thông tin hữu ích nhất để người đọc quyết định nấu món này. ' +
            JSON.stringify(facts),
        }),
      });
      if (!result.ok) {
        await result.body?.cancel();
        return facts[0];
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of result.body) {
        size += chunk.length;
        if (size > 8192) return facts[0];
        chunks.push(chunk);
      }
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (payload.done !== true) return facts[0];
      const { choice } = JSON.parse(payload.response);
      return Number.isInteger(choice) ? (facts[choice] ?? facts[0]) : facts[0];
    } catch {
      return facts[0];
    } finally {
      busy = false;
    }
  };
}
