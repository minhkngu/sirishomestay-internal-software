import postgres from 'postgres'

try {
  process.loadEnvFile('.env.local')
} catch {
  /* không có .env.local: dùng biến môi trường hiện có */
}

/**
 * Cài (hoặc gỡ) lịch pg_cron của Supabase gọi `POST <url>/api/telegram/scheduled-run` để gửi tin Telegram hẹn giờ.
 * Gói Vercel Hobby chỉ chạy lịch mỗi 15 phút có độ lệch; pg_cron gọi đều theo phút nên tin đến gần giờ hẹn hơn.
 *
 * Chạy riêng cho từng cơ sở dữ liệu (thử, thật), chạy lại nhiều lần an toàn:
 *   DATABASE_URL=... CRON_SECRET=... npm run db:setup-telegram-cron -- --url https://siris-test.vercel.app
 *   npm run db:setup-telegram-cron -- --remove
 * Tuỳ chọn: --every "<biểu thức cron>" (mặc định mỗi 5 phút). CRON_SECRET phải trùng biến CRON_SECRET của app đích.
 */
const JOB_NAME = 'telegram-scheduled-run'
const SECRET_NAME = 'telegram_cron_secret'

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('Thiếu DATABASE_URL')
  const sql = postgres(databaseUrl, { prepare: false, max: 1 })
  try {
    if (process.argv.includes('--remove')) {
      const removed = await sql`select cron.unschedule(${JOB_NAME}) as ok`.catch(() => [{ ok: false }])
      console.log(removed[0]?.ok ? `Đã gỡ lịch ${JOB_NAME}` : `Không có lịch ${JOB_NAME} để gỡ`)
      return
    }

    const rawUrl = argValue('--url')
    const secret = process.env.CRON_SECRET
    const every = argValue('--every') ?? '*/5 * * * *'
    if (!rawUrl) throw new Error('Thiếu --url (địa chỉ gốc của app, ví dụ https://siris-test.vercel.app)')
    if (!secret || secret.length < 16) throw new Error('Thiếu CRON_SECRET (ít nhất 16 ký tự)')
    const base = new URL(rawUrl)
    if (base.protocol !== 'https:') throw new Error('--url phải là https')
    const target = `${base.origin}/api/telegram/scheduled-run`

    await sql.unsafe('create extension if not exists pg_cron with schema pg_catalog')
    await sql.unsafe('create extension if not exists pg_net with schema extensions')

    const existing = await sql<{ id: string }[]>`select id from vault.secrets where name = ${SECRET_NAME}`
    if (existing[0]) await sql`select vault.update_secret(${existing[0].id}::uuid, ${secret})`
    else await sql`select vault.create_secret(${secret}, ${SECRET_NAME}, 'Mã gọi route tin Telegram hẹn giờ')`

    const literal = `'${target.replace(/'/g, "''")}'`
    const command = `select net.http_post(
      url := ${literal},
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = '${SECRET_NAME}')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 25000
    )`
    const [job] = await sql<{ id: string }[]>`select cron.schedule(${JOB_NAME}, ${every}, ${command}) as id`
    console.log(`Đã cài lịch ${JOB_NAME} (job ${job?.id}): "${every}" gọi ${target}`)
    console.log('Xem kết quả gọi: select * from net._http_response order by created desc limit 5;')
  } finally {
    await sql.end()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
