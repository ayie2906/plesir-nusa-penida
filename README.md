# Plesir Nusa Penida

Booking website and admin for a travel agent on Nusa Penida. Customers choose destinations as add-ons, a car, a driver and extras, see the full price, and send a booking request. You confirm it in the admin and the customer gets an email.

## Put it online

The site needs a server, so GitHub Pages cannot run it. This setup can run on free plans.

1. **Database.** Create a free database at [turso.tech](https://turso.tech). Copy its URL (`libsql://...`) and a token.
2. **Email.** Create a free account at [brevo.com](https://www.brevo.com). Add and verify your sender address, then create an API key.
3. **Website.** Create an account at [render.com](https://render.com), choose **New > Blueprint** and pick this repository. Fill in:

| Name | What to enter |
|---|---|
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your admin login. The password needs at least 10 characters |
| `DATABASE_URL`, `DATABASE_AUTH_TOKEN` | From Turso |
| `MAIL_FROM` | `Plesir Nusa Penida <your-verified@address.com>` |
| `BREVO_API_KEY` | From Brevo |

4. Open `/admin`, go to **Settings** and press **Send test email**.
5. With your own domain, also set `BASE_URL` to its address, for example `https://plesirnusapenida.com`. Email links use it.

Do not skip the database on a free host: without it, bookings are stored on the server's own disk and disappear at the next restart. Free plans can also be slow on the first visit after a quiet period.

## Before you open bookings

- Replace the four sample drivers (Wayan, Made, Nyoman, Ketut) with your real drivers, with phone numbers.
- Set your real cars and how many you have of each. The site stops taking bookings when all are taken.
- Check the prices. Sources are in [docs/PRICE-RESEARCH.md](docs/PRICE-RESEARCH.md).
- Add your WhatsApp number, email and address in Settings.
- Replace the photos with your own. The current ones load from Unsplash, and some are illustrative.

## Turn on emails

Use **one** option: `BREVO_API_KEY`, or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS` (for Gmail, use an app password). Set `MAIL_FROM` as well. Some free hosts block SMTP; Brevo works everywhere.

| When | Who gets an email |
|---|---|
| New booking | Customer (request received) and you |
| You confirm, or automatic confirmation is on | Customer (confirmation with driver, phone and price) |
| You cancel | Customer |

**Sent emails** in the admin shows each email and any error.

## Run it on your computer

Needs [Node.js](https://nodejs.org) 20.12 or newer.

```
npm install
npm start                # http://localhost:3000 and /admin
npm test
```

Test login on your own computer: username `admin`, password `123456`. While it is in use, the site only opens on that computer. A live server never gets this login; it uses your `ADMIN_EMAIL` and `ADMIN_PASSWORD`. To test emails, copy `.env.example` to `.env` and fill it in.

Forgot the password? Change `ADMIN_PASSWORD` and restart.

## Logo

Files are in `public/img`: `logo-on-light`, `logo-on-dark`, `logo-stacked-on-light`, `logo-stacked-on-dark` (SVG and PNG), `icon.svg` and `icon-512.png`.

## Preview on GitHub Pages

A test version without a server is at https://ayie2906.github.io/plesir-nusa-penida/ (admin: `admin` / `123456`). Bookings and changes stay in each visitor's own browser and no email is sent. `node preview/build.mjs` builds it into `preview/dist`; the `gh-pages` branch holds the published copy.
