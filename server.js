// 《卧龙传》联网服务器：账号 / 云存档 / 排行榜 / 异步PvP阵容
// 零依赖，Node >= 16 直接运行： node server.js
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'wolong-db.json');
let db = { users: {} };
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) {}
function persist() { fs.writeFileSync(DB_FILE, JSON.stringify(db)); }
const hash = (pw, salt) => crypto.createHash('sha256').update(salt + ':' + pw).digest('hex');
const token = () => crypto.randomBytes(24).toString('hex');

function send(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  });
  res.end(JSON.stringify(obj));
}
function auth(req) {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  for (const [name, u] of Object.entries(db.users)) if (u.token === t && t) return { name, u };
  return null;
}
function publicInfo(name, u) {
  return {
    name, level: u.level || 1, wins: u.wins || 0, losses: u.losses || 0,
    power: u.power || 0, updatedAt: u.updatedAt || 0,
  };
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, 200, {});
  let body = '';
  req.on('data', c => { body += c; if (body.length > 2e6) req.destroy(); });
  req.on('end', () => {
    let data = {};
    try { data = body ? JSON.parse(body) : {}; } catch (e) {}
    const url = req.url.split('?')[0];
    try {
      if (url === '/' || url === '/health')
        return send(res, 200, { ok: true, game: '卧龙传', players: Object.keys(db.users).length });

      if (url === '/register' && req.method === 'POST') {
        const { name, password } = data;
        if (!name || !password || name.length > 16 || password.length < 4)
          return send(res, 400, { error: '名字1-16字，密码至少4位' });
        if (db.users[name]) return send(res, 409, { error: '这个名字已被注册' });
        const salt = token().slice(0, 8);
        db.users[name] = { salt, pw: hash(password, salt), token: token(), level: 1, wins: 0, losses: 0, power: 0, save: null, roster: null, updatedAt: Date.now() };
        persist();
        return send(res, 200, { ok: true, token: db.users[name].token, name });
      }
      if (url === '/login' && req.method === 'POST') {
        const { name, password } = data;
        const u = db.users[name];
        if (!u || u.pw !== hash(password || '', u.salt))
          return send(res, 401, { error: '名字或密码不对' });
        u.token = token(); persist();
        return send(res, 200, { ok: true, token: u.token, name });
      }
      if (url === '/leaderboard') {
        const list = Object.entries(db.users).map(([n, u]) => publicInfo(n, u))
          .sort((a, b) => b.level - a.level || b.wins - a.wins).slice(0, 50);
        return send(res, 200, { list });
      }
      if (url === '/players') {
        const me = auth(req);
        const list = Object.entries(db.users)
          .filter(([n, u]) => u.roster && (!me || n !== me.name))
          .map(([n, u]) => publicInfo(n, u))
          .sort((a, b) => b.power - a.power).slice(0, 50);
        return send(res, 200, { list });
      }

      const me = auth(req);
      if (!me) return send(res, 401, { error: '请先登录' });
      const u = me.u;

      if (url === '/save' && req.method === 'POST') {
        if (!data.save) return send(res, 400, { error: '没有存档数据' });
        u.save = data.save;
        u.level = data.level || u.level;
        u.power = data.power || u.power;
        u.roster = data.roster || u.roster;
        u.updatedAt = Date.now();
        persist();
        return send(res, 200, { ok: true, updatedAt: u.updatedAt });
      }
      if (url === '/save' && req.method === 'GET')
        return send(res, 200, { save: u.save, level: u.level, updatedAt: u.updatedAt });
      if (url === '/challenge' && req.method === 'POST') {
        const target = db.users[data.name];
        if (!target || !target.roster) return send(res, 404, { error: '对方还没有上传阵容' });
        return send(res, 200, { name: data.name, level: target.level, roster: target.roster });
      }
      if (url === '/result' && req.method === 'POST') {
        if (data.win) u.wins = (u.wins || 0) + 1; else u.losses = (u.losses || 0) + 1;
        const target = db.users[data.name];
        if (target) { if (data.win) target.losses = (target.losses || 0) + 1; else target.wins = (target.wins || 0) + 1; }
        persist();
        return send(res, 200, { ok: true, wins: u.wins, losses: u.losses });
      }
      return send(res, 404, { error: '接口不存在' });
    } catch (e) {
      return send(res, 500, { error: '服务器错误' });
    }
  });
});
server.listen(PORT, () => console.log('卧龙传服务器已启动，端口 ' + PORT));
