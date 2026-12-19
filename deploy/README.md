# Putting Team Hub online

Everything runs on one AWS EC2 server in Mumbai. The database is MongoDB Atlas (free M0).
There's no domain yet, so the address will be `https://<your-ip-with-dashes>.sslip.io`, a free name that
points at your server and gets a real HTTPS certificate. When you buy a domain later, changing it is a
one-line edit.

**Who does what**
- **You:** steps 1–4, inside your AWS and Atlas accounts. They involve your logins and billing, so only you should do them.
- **Claude:** steps 5 and 7, from this computer over SSH.
- **You:** step 6. You type the database password on the server yourself, so it never goes through chat.

---

## 1. AWS: billing alert (2 minutes, do this first)

1. AWS console → search **Billing and Cost Management** → **Budgets** → **Create budget**.
2. Pick **Use a template** → **Monthly cost budget**.
3. Amount: e.g. **$25**. Email: yours. → **Create budget**.
   You'll get an email at 85% and 100% of that amount.

## 2. AWS: the server (about 10 minutes)

1. Top-right region menu → **Asia Pacific (Mumbai) ap-south-1**.
2. **EC2** → **Launch instance**:
   - **Name:** `teamhub`
   - **Image:** Ubuntu Server **24.04 LTS**, architecture **64-bit (Arm)**
   - **Instance type:** **t4g.small** (2 GB). Roughly $12–15 a month. A t4g.micro (1 GB) is cheaper but tight.
   - **Key pair:** **Create new key pair** → name `teamhub`, type **ED25519**, format **.pem** → it downloads.
     Move it to `C:\Users\<you>\.ssh\teamhub.pem`. Keep it private: anyone with this file can log in to the server.
     If SSH later says **UNPROTECTED PRIVATE KEY FILE**, run this once in PowerShell:
     `icacls "$env:USERPROFILE\.ssh\teamhub.pem" /inheritance:r /grant:r "$($env:USERNAME):(R)"`
   - **Network settings** → **Edit**:
     - SSH (port 22): Source type **My IP**. Not "Anywhere".
     - **Add security group rule:** HTTP, port 80, Source **Anywhere** (needed to get the HTTPS certificate).
     - **Add security group rule:** HTTPS, port 443, Source **Anywhere**.
   - **Storage:** 20 GiB **gp3**.
   - **Advanced details**: **Metadata version** → **V2 only (token required)**; leave **IAM instance profile** empty.
   - **Launch instance**.
3. Give it a fixed address: **EC2** → **Elastic IPs** → **Allocate Elastic IP address** → **Allocate**.
   Then **Actions** → **Associate Elastic IP address** → choose the `teamhub` instance → **Associate**.
   Note the IP, e.g. `13.233.45.67`. (A public IPv4 address costs about $3.6 a month.)

If your home or office internet IP changes and SSH stops connecting, edit the SSH rule's source to **My IP** again.

## 3. MongoDB Atlas: the database (about 5 minutes)

1. **Clusters** → **Create** → **M0 (Free)** → provider **AWS**, region **Mumbai (ap-south-1)** → name `teamhub`.
2. **Security → Database Access** → **Add New Database User**:
   - Username: `teamhub`
   - **Autogenerate Secure Password** → copy it somewhere safe for a few minutes.
   - Role: **Read and write to any database**.
3. **Security → Network Access** → **Add IP Address** → enter the **Elastic IP** from step 2 → **Confirm**.
   Then delete every other entry, including `0.0.0.0/0` and your own IP that the quick-start may have added:
   the database must accept only your server.
4. **Clusters** → **Connect** → **Drivers** → copy the connection string
   (`mongodb+srv://teamhub:<db_password>@teamhub.xxxxx.mongodb.net/?…`).
   You'll paste it in step 6 with the real password in place of `<db_password>`.

## 4. Tell Claude

Send just these two things in chat: the **Elastic IP**, and the **path** of the key file
(e.g. `C:\Users\you\.ssh\teamhub.pem`). Never send the file's contents, or any password.

## 5. Claude sets up the server

`deploy/bootstrap.sh <ip> <key>` installs and configures:
- Node.js (checksum-verified)
- Caddy, for automatic HTTPS
- automatic security updates for Ubuntu and Caddy, with a restart at 04:00 IST on nights when one is needed
  (Node.js and the app's own packages are updated by Claude: ask about once a month)
- a locked-down service that restarts itself
- the backup tools

## 6. You: enter the database secret, on the server

In **PowerShell** on this computer (Claude will give you the exact line):

```bash
ssh -t -i C:\Users\you\.ssh\teamhub.pem ubuntu@<ip> sudo teamhub-secrets
```

Paste the connection string when asked. Typing is hidden. It prints a **one-time setup code**: keep it for step 8.

## 7. Claude deploys and tests

`deploy/deploy.sh <ip> <key>` ships the current commit. If the new version doesn't start, it switches back to the previous one by itself. Claude then tests the live site.

## 8. You: create your Founder account

1. Open `https://<ip-with-dashes>.sslip.io` → **Set up Team Hub** → enter the setup code, your name, email and a password.
2. Then remove the setup code: `ssh -t -i … ubuntu@<ip> sudo teamhub-secrets --drop-setup`.
3. Add your team on the **People** page.

---

## Video calls on Vercel (about 5 minutes)

1. Create a free account at <https://cloud.livekit.io> with one project, on the **Build (free)** plan.
2. **Settings → API keys → Create key**, and keep that page open.
3. In PowerShell, in this folder: `node scripts/live-calls.mjs`. It asks for the project URL, API key and API secret, checks them, and copies them for Vercel.
4. Vercel → **Settings → Environment Variables**: click in the first empty Key box, press Ctrl+V, **Save**. Then redeploy.
5. LiveKit → **Settings → Webhooks → Create**: URL `https://contract-to-code-work.vercel.app/api/livekit/webhook`, signing key = the key from step 2.

## Video calls on AWS (when you have a LiveKit account, about 5 minutes)

Until you do this the app works without calls: no call buttons are shown.

1. Create a free account at <https://cloud.livekit.io>. Make one project called `team-hub` and stay on the **Build (free)** plan. No card is needed. It allows 5,000 minutes and 50 GB a month, added up over everyone; at the limit calls stop until the 1st and you are not billed.
2. In the project: **Settings → API keys → Create key**. Keep that page open. Don't paste the secret into chat.
3. In PowerShell, with your own path and address, then answer its three questions (project URL, API key, API secret):

   ```powershell
   ssh -t -i C:\Users\you\.ssh\teamhub.pem ubuntu@<ip> sudo teamhub-secrets --calls
   ```

4. In LiveKit: **Settings → Webhooks → Create**. URL: `https://<your hub address>/api/livekit/webhook`, signing key: the key from step 2. This tells the hub at once when someone joins or leaves.
5. Tell Claude "calls are set up", to check a real call.

## Backups (when you have a Backblaze B2 account)

Daily at 02:30 IST, encrypted. The server only has the *public* key, so even someone who broke into the
server couldn't read old backups. **Object Lock** makes every backup undeletable for 14 days, by anyone,
including a stolen server key. After that, B2's lifecycle rule removes it. If a backup fails, a loud line is written
to the server log (and, if you later choose a free alert service, you get notified).

1. **Your encryption key:** in PowerShell run `winget install FiloSottile.age`, then `age-keygen -o teamhub-backup-key.txt`.
   - The file holds your **private key**. Keep it in your password manager and somewhere offline: without it, backups can't be opened.
   - The line `# public key: age1…` is the **public key**, used in step 3.
2. **Backblaze B2:**
   - **Buckets** → **Create a Bucket**: name e.g. `ctc-teamhub-backups`, **Private**, **Object Lock: Enable**.
     Then on the bucket: **Object Lock** → default retention **Compliance**, **14 days**.
   - The bucket's **Lifecycle Settings** → **Use custom lifecycle rules**: file prefix `teamhub-`,
     hide files **14** days after uploading, delete **1** day after hiding.
   - **Application Keys** → **Add a New Application Key**: access to that bucket only, **Read and Write**.
3. On the server: `ssh -t -i … ubuntu@<ip> sudo teamhub-backup-setup`.
   It asks for the bucket, keyID, applicationKey (hidden) and your **public** key, then runs the first backup.
4. **Prove a restore works:** `ssh -t -i … ubuntu@<ip> sudo teamhub-restore-test`.
   - Paste your **private** key when asked. It stays in memory only and is never saved on the server.
   - The test restores the newest backup into a scratch database, compares it with the live one, then deletes the scratch copy.

## Everyday commands (on the server)

| What | Command |
| --- | --- |
| Is it running? | `systemctl status teamhub` |
| Recent app logs | `journalctl -u teamhub -n 100` |
| Last backups | `journalctl -u teamhub-backup -n 20` |
| Restart | `sudo systemctl restart teamhub` |
