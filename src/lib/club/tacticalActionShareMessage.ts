type ShareCopy = {
  hello: (firstName: string) => string;
  instruction: string;
  regards: string;
};

const messages = {
  en: { hello: (name) => name ? 'Hello ' + name + ',' : 'Hello,', instruction: 'This is the tactical plan you should check.', regards: 'Regards,' },
  fr: { hello: (name) => name ? 'Bonjour ' + name + ',' : 'Bonjour,', instruction: 'Voici le plan tactique que tu dois consulter.', regards: 'Cordialement,' },
  de: { hello: (name) => name ? 'Hallo ' + name + ',' : 'Hallo,', instruction: 'Hier ist der taktische Plan, den du dir ansehen sollst.', regards: 'Viele Grüße,' },
  it: { hello: (name) => name ? 'Ciao ' + name + ',' : 'Ciao,', instruction: 'Questo è il piano tattico che devi consultare.', regards: 'Un saluto,' },
  es: { hello: (name) => name ? 'Hola, ' + name + ':' : 'Hola:', instruction: 'Este es el plan táctico que debes revisar.', regards: 'Saludos,' },
  pt: { hello: (name) => name ? 'Olá, ' + name + '!' : 'Olá!', instruction: 'Este é o plano tático que deves consultar.', regards: 'Cumprimentos,' },
  ru: { hello: (name) => name ? 'Привет, ' + name + '!' : 'Привет!', instruction: 'Вот тактический план, который тебе нужно посмотреть.', regards: 'С уважением,' },
  hi: { hello: (name) => name ? 'नमस्ते ' + name + ',' : 'नमस्ते,', instruction: 'यह वह रणनीतिक योजना है जिसे तुम्हें देखना चाहिए।', regards: 'सादर,' },
  zh: { hello: (name) => name ? name + '，你好！' : '你好！', instruction: '这是你需要查看的战术计划。', regards: '祝好，' },
  ar: { hello: (name) => name ? 'مرحبًا ' + name + '،' : 'مرحبًا،', instruction: 'هذه هي الخطة التكتيكية التي ينبغي لك مراجعتها.', regards: 'مع التحية،' },
  ja: { hello: (name) => name ? name + 'さん、こんにちは。' : 'こんにちは。', instruction: '確認してほしい戦術プランです。', regards: 'よろしくお願いします。' },
  id: { hello: (name) => name ? 'Halo, ' + name + '!' : 'Halo!', instruction: 'Ini rencana taktis yang perlu kamu pelajari.', regards: 'Salam,' },
} satisfies Record<string, ShareCopy>;

type ShareLanguage = keyof typeof messages;

export type TacticalShareGroup = { id: string; name: string; memberCount: number };
export type TacticalShareRecipient = { id: string; name: string; firstName: string; email: string; phone: string };
export type TacticalShareDetails = {
  coachName: string;
  language: ShareLanguage;
  groups: TacticalShareGroup[];
  defaultGroupId: string;
};

export function tacticalShareLanguage(preference?: string | null): ShareLanguage {
  const code = preference?.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  return Object.prototype.hasOwnProperty.call(messages, code) ? code as ShareLanguage : 'en';
}

export function tacticalShareMessage(
  language: ShareLanguage,
  coachName: string,
  firstName: string,
  url: string,
) {
  const { hello, instruction, regards } = messages[language];
  return [hello(firstName), instruction, url, regards, coachName].join('\n');
}
