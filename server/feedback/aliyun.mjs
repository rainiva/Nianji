import { createHash, randomUUID } from 'node:crypto';
import OSS from 'ali-oss';
import nodemailer from 'nodemailer';
import { handleFeedback, parseEvent } from './handler.mjs';
import { LIMITS } from './limits.mjs';

const env = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`missing env ${name}`);
  return value;
};

async function readCount(oss, name) {
  try {
    return Number((await oss.get(name)).content.toString()) || 0;
  } catch (error) {
    if (error.code === 'NoSuchKey') return 0;
    throw error;
  }
}

// 函数角色的临时凭证会过期轮换，实例可能活得更久：凭证变了就重建客户端，不沿用旧的。
let deps = null;
let depsToken = null;
export function realDeps(context, makeOss = (config) => new OSS(config), makeSmtp = (config) => nodemailer.createTransport(config)) {
  const credentials = context.credentials;
  if (deps && depsToken === credentials.securityToken) return deps;
  const oss = makeOss({
    region: env('OSS_REGION'), bucket: env('OSS_BUCKET'), secure: true,
    accessKeyId: credentials.accessKeyId, accessKeySecret: credentials.accessKeySecret,
    stsToken: credentials.securityToken,
  });
  const smtp = makeSmtp({
    host: env('SMTP_HOST'), port: 465, secure: true,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
  });
  deps = {
    now: () => new Date(),
    newId: () => randomUUID(),
    ipHash: (ip) => createHash('sha256').update(`${env('IP_SALT')}:${ip}`).digest('hex').slice(0, 16),
    // 网页令牌的签名密钥沿用 IP_SALT（签名内容带 form: 前缀，与 IP 哈希分开），部署不必新增环境变量。
    formKey: env('IP_SALT'),
    limiter: {
      // 计数存在 OSS，按天一个对象。先读出两个计数、都没满再各加一；并发时可能多放行一两条，可以接受。
      async takeBoth(ipKey, allKey) {
        const ipName = `ratelimit/${ipKey}`;
        const allName = `ratelimit/${allKey}`;
        const [ipCount, allCount] = await Promise.all([readCount(oss, ipName), readCount(oss, allName)]);
        if (ipCount >= LIMITS.perIpPerDay || allCount >= LIMITS.allPerDay) return false;
        await Promise.all([
          oss.put(ipName, Buffer.from(String(ipCount + 1))),
          oss.put(allName, Buffer.from(String(allCount + 1))),
        ]);
        return true;
      },
    },
    store: {
      async save(record) {
        const base = `feedback/${record.date}/${record.id}`;
        await Promise.all(record.shots.map((shot, i) => oss.put(`${base}/shot-${i + 1}.jpg`, shot)));
        const { shots, ...rest } = record;
        await oss.put(`${base}/feedback.json`, Buffer.from(JSON.stringify({ ...rest, shotCount: shots.length })));
      },
    },
    mailer: {
      send: (mail) => smtp.sendMail({ from: env('MAIL_FROM'), to: env('MAIL_TO'), ...mail }),
    },
  };
  depsToken = credentials.securityToken;
  return deps;
}

/** 函数计算入口：函数配置里的处理程序写 aliyun.handler。 */
export async function handler(event, context) {
  return handleFeedback(parseEvent(event), realDeps(context));
}
