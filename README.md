<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
  <img src="docs/logo-light.png" alt="AurumCRM logo" width="360">
</picture>

# AurumCRM: free WhatsApp CRM extension and Lion CRM alternative

**AurumCRM is a free alternative to Lion CRM, with better features and no licence key.** It is a WhatsApp CRM Chrome extension that runs locally on your own device: a sales pipeline, chatbot flow builder, AI replies, message templates, follow-ups, and lead management inside WhatsApp Web.

[![Download AurumCRM ZIP](docs/download.svg)](https://github.com/shipwithankit/AurumCRM/releases/latest/download/AurumCRM.zip)

Free, about 250 KB. Works in Brave, Chrome, and Edge (version 123 or newer). [How to install](#install)

- **Free:** every feature is unlocked. No licence key, activation, login, or subscription.
- **Local:** your contacts, notes, and deals stay in your browser. There is no server.
- **AI with your own key:** Claude, OpenAI, Gemini, DeepSeek, or a local model.

> [!CAUTION]
> **Do not use the bulk message feature.** Bulk or unsolicited messaging is against WhatsApp's terms, can get your number banned permanently, and may break anti-spam and privacy laws. Please read the [disclaimer](DISCLAIMER.md) before you install.

![Pipeline](docs/pipeline.png)

## What it does

| Area | Features |
|---|---|
| **Sales** | Drag-and-drop pipeline, deals and values, contacts, notes, tags, custom fields, reminders, appointments, calendar |
| **Messages** | Templates (text, media, voice, poll, contact, location), `/` shortcuts in the chat box, scheduled messages, follow-up sequences, status scheduler |
| **Automation** | Visual chatbot flow builder, keyword rules, AI replies, webhooks, WooCommerce order updates, local API |
| **AI** | Claude, OpenAI, Gemini, DeepSeek, or your own OpenAI-compatible server. Suggest, summarise, translate, improve, transcribe |
| **Leads** | Collect businesses from a Google Maps search, message them one at a time, number check |
| **WhatsApp view** | Custom chat tabs, "Needs reply" tab, privacy blur, light and dark themes |
| **Data** | CSV import and export, full backup and restore |

![Flow builder](docs/flow-builder.png)

## Install

1. **[Download AurumCRM.zip](https://github.com/shipwithankit/AurumCRM/releases/latest/download/AurumCRM.zip)**. Right-click it, choose **Extract All**, and pick a folder you will keep, such as Documents.
2. Open `brave://extensions` (or `chrome://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the **AurumCRM** folder, the one that contains `manifest.json`.
5. Open [web.whatsapp.com](https://web.whatsapp.com) and log in. The tab bar appears on top and the panel on the right.

Turn off any other WhatsApp CRM extension first, because two of them on the same page will clash.

**Do not move, rename, or delete the folder afterwards.** The browser runs the extension from it, and your data is tied to it.

## How to use

### First steps
1. Open any chat, choose a **Stage** in the panel, and click **Add to CRM**.
2. Click the toolbar icon to open the **dashboard**.
3. In **Settings**, set your stages, tags, custom fields, and currency.
4. In **Templates**, save messages you send often. In WhatsApp, type `/` in the message box to use them.

### Chatbot flow
1. Open **Chatbot flows → Add sample flow**, or **Import** [`flows/website-enquiry.json`](flows/website-enquiry.json).
2. Click a step to edit it. Drag from a green dot to the next step to connect them.
3. Tick **On**, click **Save**, then make sure **Flows and rules are on**.
4. Test it from a second number before real customers see it.

### AI
1. Open **AI**, choose a provider, paste your own API key, and click **Save key**.
2. Click **Load list**, choose a model, and click **Test**.
3. Add your business information. Turn on the AI bot only when you are happy with its answers.

You pay the AI provider directly. Keys stay in your browser and are left out of backups.

### Map leads
1. Search Google Maps for a business type and city, then click **Collect leads** and **Save to AurumCRM**.
2. In **Map leads**, use **Message** to write to one business at a time.

![Message a lead](docs/message-lead.png)

### Message variables
`{first_name}` `{name}` `{greeting}` `{value}` `{date}`, plus any custom field such as `{city}`. Map leads also have `{business}`, `{rating}`, and `{website}`. For random wording, write `{Hi|Hello|Namaste}`.

### Local API (optional)
Open **Local API**, create a token, then run `node tools/local-api.mjs <token>`. Other programs on your computer can then send messages. It listens only on `127.0.0.1`.

### Update
Back up first (**Settings → Download backup**), [download the new ZIP](https://github.com/shipwithankit/AurumCRM/releases/latest/download/AurumCRM.zip), replace the files in the same folder, then click reload on the extensions page and refresh WhatsApp Web.

## Why choose AurumCRM as a Lion CRM alternative

| | AurumCRM |
|---|---|
| Price | Free |
| Licence key or activation | Not needed |
| Login or account | Not needed |
| Where your data is stored | Locally, in your browser |
| AI chatbot | Yes, with your own API key |
| Visual chatbot flow builder | Yes |
| Kanban sales pipeline | Yes |
| Templates and follow-up sequences | Yes, unlimited |
| Webhooks, WooCommerce, and local API | Yes |
| Cloud backup and multiple agents | No, because there is no server |

## What to expect

- **It is an early version.** Expect bugs. Most features have been checked against a simulated WhatsApp, not every real account.
- **It can break without warning.** It relies on WhatsApp Web's internals, so a WhatsApp update can stop parts of it until [WA-JS](https://github.com/wppconnect-team/wa-js) is updated.
- **Your browser must be open.** Scheduled messages, flows, and the AI bot work only while WhatsApp Web is open on your computer.
- **Your data lives in one browser.** Removing the extension deletes it. Download backups regularly.
- **Some features depend on your account.** Labels and list menus need WhatsApp Business.
- **Any automation carries risk.** Even without bulk messages, WhatsApp may limit or ban numbers that use unofficial tools. Use a number you can afford to lose.
- **There is no guarantee of support.**

## Privacy

AurumCRM has no server and no analytics. WA-JS ships with Google Analytics and external link previews; both are turned off here. Data leaves your browser only when you set up a feature that sends it:

| Feature | What is sent, and where |
|---|---|
| AI | Recent messages of that chat and your business information, to the provider you chose |
| Webhooks and flow HTTP steps | Event data, which can include message text, to the address you enter |
| Order updates | A request to your own WooCommerce store |

## Disclaimer

- **Do not use bulk messages or send unsolicited messages.** The feature exists in the code, but the author does not recommend, support, or take responsibility for its use.
- Not affiliated with, endorsed by, or connected to WhatsApp, Meta, Google, or Lion CRM. Lion CRM is named only for comparison.
- Provided as is, without warranty. You are responsible for how you use it, including any ban, data loss, or legal claim.

Full text: [DISCLAIMER.md](DISCLAIMER.md)

## FAQ

**Is there a free WhatsApp CRM with no licence key?**
Yes. AurumCRM is a free WhatsApp CRM extension. Install it and use every feature without activation.

**Is AurumCRM a Lion CRM alternative?**
Yes. It covers the same kind of work (pipeline, templates, chatbot, reminders, and lead management) with its own code, and runs locally on your device. It is not affiliated with Lion CRM.

**Does it work with WhatsApp Business?**
Yes, through WhatsApp Web. Labels and list menus need a WhatsApp Business account.

**Is my data uploaded anywhere?**
No, unless you turn on a feature that sends it, such as AI or webhooks. See [Privacy](#privacy).

**Which browsers does it support?**
Brave, Chrome, and Edge on a computer. It does not run on phones.

## Licence

All rights reserved. You may download and use AurumCRM for your own work at no cost. Copying, modifying, redistributing, or selling it needs written permission. See [LICENSE](LICENSE).

## Third-party code

[WA-JS](https://github.com/wppconnect-team/wa-js) 4.8.5 by the WPPConnect Team, Apache License 2.0, unmodified, in `vendor/`. See [`vendor/WA-JS-LICENSE.txt`](vendor/WA-JS-LICENSE.txt).

---

**Keywords:** WhatsApp CRM, free WhatsApp CRM, WhatsApp Web CRM, WhatsApp CRM Chrome extension, Lion CRM alternative, free Lion CRM alternative, WhatsApp CRM without licence key, local WhatsApp CRM, WhatsApp chatbot builder, WhatsApp AI chatbot, WhatsApp sales pipeline, WhatsApp Kanban CRM, WhatsApp lead management, WhatsApp message templates, WhatsApp follow-up, CRM for small business India, CRM for freelancers
