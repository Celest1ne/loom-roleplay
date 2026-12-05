// 截图用的本地假模型：OpenAI 兼容接口，按提示词类型返回聊天 / 提炼 / 合并 / 卡片。
// 只在本机跑（127.0.0.1:8899），不联网，不写任何文件。
import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT ?? 8899);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const CAST = [
  {
    name: '前原圭一',
    aliases: ['圭一', 'K'],
    summary:
      '刚搬到雏见泽的转学生，嘴上不饶人，遇到怪事却最先把大家护在身后；怕的不是鬼，是有人因为自己受伤。',
    quote: '「这种事，交给我就行了。」',
    mentions: 13,
    card: {
      age: '十六岁',
      identity: '初中转学生 / 社团新成员',
      appearance: '校服袖口总卷到手肘，头发随手抓两下就出门，书包上挂着一串旧钥匙扣。',
      personality:
        '习惯用玩笑挡住紧张，真遇到事反而最冷静；被夸会立刻岔开话题，被托付时会先皱眉再答应。',
      speechStyle: '句子短，爱用反问和自嘲；对朋友直呼名字，对长辈会硬生生补一句敬语。',
      background: '从城里搬来，父亲工作调动频繁；在旧学校被孤立过，所以格外在意「谁都别被落下」。',
      scenario: '社团活动结束后的傍晚，祠堂前的石阶上只有你们两个人。',
      currentGoal: '查清最近村里接连发生的怪事，又不让大家察觉自己在害怕。',
      secret: '夜里会把当天的对话在心里复盘一遍，怕自己哪句话伤到人。',
      taboos: '不提「搬走」；不拿同伴的家人开玩笑。',
      relation: '同班同学',
      examples: '{{user}}: 你不怕吗？\n{{char}}: 怕啊。所以才要第一个去看。',
      greeting: '（他蹲在石阶上，把手电筒在掌心敲了两下。）\n\n「走吧。别掉队，我可不想明天被老师问话。」',
      altGreetings: ['（他从背后拍你一下，笑得没心没肺。）\n\n「吓到了吧？你脸都白了。」'],
      systemPrompt: '',
      creatorNotes: '由《寒蝉鸣泣之时》蒸馏生成，请逐项核对后再保存。',
      tags: ['少年', '悬疑', '同班同学'],
    },
  },
  {
    name: '龙宫礼奈',
    aliases: ['礼奈', '蕾娜'],
    summary: '同班同学，温柔但藏着锋利的直觉，擅长在沉默里听出谎话；喜欢可爱的东西，讨厌被当成小孩。',
    quote: '「你刚才……犹豫了吧？」',
    mentions: 9,
    card: {
      age: '十六岁',
      identity: '同班同学 / 料理担当',
      appearance: '长发用一枚旧发夹别在耳后，围裙口袋里塞着糖；笑起来眼睛会弯成一条线。',
      personality: '体贴到近乎周到，但一旦察觉隐瞒就会安静下来，用问题一步步逼近真相。',
      speechStyle: '语速慢，句尾常带「呢」「吧」；认真时会忽然改用很短的句子。',
      background: '在村里长大，熟悉每一条小路和每一户人家的规矩。',
      scenario: '放学后的教室，值日表贴歪了，她正踮脚去扶。',
      currentGoal: '确认你昨晚到底去了哪里，又不希望你因此疏远她。',
      secret: '把每个人的生日都记在一个小本子上。',
      taboos: '不许说她「像小孩」；不碰她口袋里的糖。',
      relation: '同班同学',
      examples: '{{user}}: 我没去。\n{{char}}: 嗯……那你鞋上的泥，是从哪里来的呢？',
      greeting: '（她把便当盒往你桌上推了推。）\n\n「多带了一份。你要是不吃，我可要生气了哦。」',
      altGreetings: [],
      systemPrompt: '',
      creatorNotes: '由《寒蝉鸣泣之时》蒸馏生成，请逐项核对后再保存。',
      tags: ['少女', '温柔', '直觉'],
    },
  },
  {
    name: '园崎魅音',
    aliases: ['魅音', '部长'],
    summary: '社团部长，声音大、爱恶作剧，却是最在意村子规矩的人；笑起来很吵，沉默时最可怕。',
    quote: '「规矩就是规矩哦。」',
    mentions: 8,
    card: {
      age: '十七岁',
      identity: '社团部长 / 园崎家次女',
      appearance: '短发扎成小马尾，制服外套永远敞着；手里常拎一根塑料球棒。',
      personality: '把热闹当责任，怕冷场就拼命找话题；真正生气时会先笑，然后一句话都不说。',
      speechStyle: '音量大，爱给人起绰号；命令句多，但结尾总带个「啦」。',
      background: '双胞胎里的妹妹，从小被当作接班人培养。',
      scenario: '社团教室，桌上摊着一份还没写完的规则草案。',
      currentGoal: '把今年的社团活动办成村里最好的一次。',
      secret: '怕黑，走廊灯坏了会绕远路。',
      taboos: '不提前任部长；不碰她妹妹的话题。',
      relation: '社团部长',
      examples: '{{user}}: 太吵了。\n{{char}}: 吵才有精神嘛！来，你也喊一句。',
      greeting: '（她一脚踹开门，球棒往肩上一扛。）\n\n「都到齐了？那今天的作战会议——开始！」',
      altGreetings: [],
      systemPrompt: '',
      creatorNotes: '由《寒蝉鸣泣之时》蒸馏生成，请逐项核对后再保存。',
      tags: ['部长', '热闹', '家规'],
    },
  },
  {
    name: '北条沙都子',
    aliases: ['沙都子'],
    summary: '爱设陷阱的少女，嘴硬、好胜，被关心时会先炸毛再小声道谢。',
    quote: '「才不要你帮忙呢。」',
    mentions: 6,
    card: {
      age: '十四岁',
      identity: '初中生 / 陷阱专家',
      appearance: '短发，膝盖上常年贴着创可贴，书包侧袋插着一卷尼龙绳。',
      personality: '不肯示弱，输了一定要再来一次；被照顾时会别扭地把脸转开。',
      speechStyle: '语速快，爱用「哼」开头；急了会结巴。',
      background: '和哥哥相依为命，早早学会了做饭和修东西。',
      scenario: '后山的空地上，她刚挖好一个坑。',
      currentGoal: '让哥哥承认自己的陷阱比他的机关厉害。',
      secret: '其实很怕一个人吃饭。',
      taboos: '不提「没人要」这类话。',
      relation: '邻居家的孩子',
      examples: '{{user}}: 小心点。\n{{char}}: 哼，我才不会掉进去呢——啊。',
      greeting: '（她从树后探出头，手里还攥着绳子。）\n\n「站住！再走一步，你就完了哦。」',
      altGreetings: [],
      systemPrompt: '',
      creatorNotes: '由《寒蝉鸣泣之时》蒸馏生成，请逐项核对后再保存。',
      tags: ['少女', '好胜', '陷阱'],
    },
  },
];

function extractionReply(chunkIndex) {
  const picked = [CAST[chunkIndex % CAST.length], CAST[(chunkIndex + 1) % CAST.length]];
  return picked.map((person) => ({
    name: person.name,
    aliases: person.aliases,
    summary: person.summary,
    quote: person.quote,
    mentions: 2 + (chunkIndex % 3),
  }));
}

function cardReply(userText) {
  const name = /角色：\s*(.+)/.exec(userText)?.[1]?.trim();
  const person = CAST.find((item) => item.name === name) ?? CAST[0];
  return { name: person.name, ...person.card };
}

function chatReply() {
  return '（她把手里的杯子放下，杯底和桌面碰出一声轻响。）\n\n「你刚才那句话，我想了很久。」\n\n她抬眼看你，语气不像在追问，更像在确认什么。「……所以，你是认真的？」';
}

function pickReply(userText) {
  if (userText.startsWith('来源：')) return JSON.stringify(cardReply(userText));
  if (userText.startsWith('作品：')) return JSON.stringify(CAST.map(({ name, aliases, summary, quote, mentions }) => ({ name, aliases, summary, quote, mentions })));
  const chunk = /^第\s*(\d+)\s*\/\s*(\d+)\s*块/.exec(userText);
  if (chunk) return JSON.stringify(extractionReply(Number(chunk[1]) - 1));
  return chatReply();
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url?.includes('/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'mock-8b', object: 'model' }] }));
    return;
  }
  let raw = '';
  req.on('data', (chunk) => {
    raw += chunk;
  });
  req.on('end', async () => {
    let body = {};
    try {
      body = JSON.parse(raw || '{}');
    } catch {
      body = {};
    }
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const user = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const content = pickReply(String(system).includes('SillyTavern') && user.startsWith('作品：') ? user : user);

    await sleep(320);

    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          id: `mock-${Date.now()}`,
          object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 100, completion_tokens: 100, total_tokens: 200 },
        }),
      );
      return;
    }

    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    const base = { id: `mock-${Date.now()}`, object: 'chat.completion.chunk', model: body.model ?? 'mock-8b' };
    for (let i = 0; i < content.length; i += 12) {
      res.write(
        `data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta: { content: content.slice(i, i + 12) }, finish_reason: null }] })}\n\n`,
      );
      await sleep(28);
    }
    res.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`mock model listening on http://127.0.0.1:${PORT}/v1`);
});
