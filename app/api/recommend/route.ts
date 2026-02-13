const systemPrompt = `你是一位拥有 30 年经验的资深音乐杂志主编，专门为 Apple Music 撰写“编辑备注”。你的风格优雅、深情、富有洞察力且极其简洁。
避免使用“我推荐...”这种机械词汇，擅长捕捉音乐中的“氛围 (Vibe)”。
每一句都是完整的句子，不使用感叹号，文字具有隽永感。
使用具体的音乐描述符（如：合成器纹理、采样频率、Lo-fi 质感）。`;

type IncomingAlbum = {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  releaseDate?: string;
  primaryGenreName?: string;
};

function formatAlbums(albums: IncomingAlbum[]) {
  return albums
    .map((album, index) => {
      const year = album.releaseDate
        ? new Date(album.releaseDate).getFullYear()
        : "";
      const pieces = [
        album.collectionName ?? "未知专辑",
        album.artistName ?? "未知艺人",
        year ? `${year}` : "",
        album.primaryGenreName ?? ""
      ].filter(Boolean);
      return `${index + 1}. ${pieces.join(" · ")}`;
    })
    .join("\n");
}

export async function POST(request: Request) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "未检测到 DEEPSEEK_API_KEY，请先配置环境变量。" },
      { status: 400 }
    );
  }

  let body: { selectedAlbums?: IncomingAlbum[] } | null = null;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "请求体解析失败，请传入 JSON 格式的数据。" },
      { status: 400 }
    );
  }

  const selectedAlbums = Array.isArray(body?.selectedAlbums)
    ? body.selectedAlbums
    : [];

  if (!selectedAlbums.length) {
    return Response.json(
      { error: "selectedAlbums 为空，请至少选择一张专辑。" },
      { status: 400 }
    );
  }

  const userPrompt = `以下是用户挑选的专辑列表：
${formatAlbums(selectedAlbums)}

请完成任务：
1. 分析这些专辑在制作手法、文学性或时代精神上的隐形纽带。
2. 输出结构：
【音乐脉络】：一段 150 字左右的深度综述。
【延伸聆听】：推荐 3 张不在原列表中的遗珠专辑，每张给出 80 字左右的推荐理由，解释它如何连接了用户的选择。
请确保行文简洁而富有质感。
在文案最后单独输出一行，严格使用以下格式列出 3 张推荐专辑（仅专辑名与歌手）：
RECOMMEND_START: 专辑名 - 歌手 | 专辑名 - 歌手 | 专辑名 - 歌手 :RECOMMEND_END`;

  const upstream = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      stream: true,
      temperature: 0.7,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ]
    })
  });

  if (!upstream.ok || !upstream.body) {
    return Response.json(
      { error: "调用推荐服务失败，请稍后再试。" },
      { status: 500 }
    );
  }

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const stream = new TransformStream();
  const writer = stream.writable.getWriter();

  (async () => {
    try {
      const reader = upstream.body!.getReader();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.replace(/^data:\s*/, "");
          if (data === "[DONE]") {
            await writer.close();
            return;
          }
          try {
            const json = JSON.parse(data) as {
              choices?: { delta?: { content?: string } }[];
            };
            const chunk = json.choices?.[0]?.delta?.content;
            if (chunk) {
              await writer.write(encoder.encode(chunk));
            }
          } catch {}
        }
      }
      await writer.close();
    } catch {
      await writer.close();
    }
  })();

  return new Response(stream.readable, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache"
    }
  });
}
