# CAD Task Manager

A new cloud-ready Task Manager based on the earlier Secure Applications coursework concepts. **This is a newly written implementation, not a copy of the earlier project.**

## Architecture

Browser (standalone HTML/CSS/JS frontend) -> JSON REST API (Express/Node.js) -> SQLite database on EC2 EBS storage. The frontend is separate source code and communicates through `fetch()`, but both are delivered under the same HTTPS origin to simplify secure cookie authentication.

## Local setup (Windows PowerShell)

1. Install Node.js 20+ (Node 22 recommended).
2. Open the folder in VS Code.
3. `Copy-Item .env.example .env`
4. Edit `.env` and replace SESSION_SECRET with a strong random value of at least 32 characters.
5. `npm install`
6. `npm test`
7. `npm start`
8. Open `http://localhost:3000`.

Do not commit `.env` or `data/`.

## REST endpoints

- GET `/api/health`
- POST `/api/auth/register`, POST `/api/auth/login`, POST `/api/auth/logout`, GET `/api/auth/me`
- GET `/api/tasks`, GET `/api/tasks/stats`, GET `/api/tasks/:id`
- POST `/api/tasks`, PUT `/api/tasks/:id`, PATCH `/api/tasks/:id/status`, PATCH `/api/tasks/:id/checklist/:itemId`, DELETE `/api/tasks/:id`

All task endpoints require a logged-in session. API returns JSON. Queries are parameterised and scoped to user ID.

## AWS EC2 deployment outline

**Do not publicly deploy over HTTP with production secure cookies. HTTPS is required.**

1. Create an EC2 Ubuntu instance with a persistent EBS volume. Restrict SSH to your IP (or use SSM); allow ports 80 and 443. Set a billing budget. Attach an IAM instance profile with `AmazonSSMManagedInstanceCore` for Systems Manager.
2. Install Node.js 22, Git, Nginx and Certbot. Verify SSM agent is online. Assign an Elastic IP or configure DNS to point to the instance.
3. Clone your **public CAD repository** to `/opt/cad-taskmanager` and ensure the `ubuntu` service account owns it. Install packages with `npm install --omit=dev`.
4. Create `/etc/cad-taskmanager.env` (root-readable, not committed) with `NODE_ENV=production`, `PORT=3000`, `TRUST_PROXY=1`, `DATA_DIR=/var/lib/cad-taskmanager`, and a strong `SESSION_SECRET`. Create `/var/lib/cad-taskmanager` owned by `ubuntu`; keep it **outside** the Git checkout. Ensure the EBS storage persists and arrange snapshots/backups.
5. Copy `deploy/cad-taskmanager.service` to `/etc/systemd/system/`, run `sudo systemctl daemon-reload`, `sudo systemctl enable --now cad-taskmanager`.
6. Copy `deploy/nginx.conf` to `/etc/nginx/sites-available/cad-taskmanager`, replace `YOUR_DOMAIN` with your real domain, enable the site, check `sudo nginx -t`, and reload Nginx. Configure HTTPS using `sudo certbot --nginx -d YOUR_DOMAIN`. For a demo without a domain, use a trusted HTTPS endpoint before setting production secure cookies.
7. Install `deploy/deploy-cad-taskmanager` at `/usr/local/bin/deploy-cad-taskmanager`, `sudo chmod 755` it. Ensure the repo can be pulled without interactive authentication.
8. Set up a GitHub OIDC IAM role restricted to **your repository's main branch**, with `ssm:SendCommand` on the instance and SSM document and `ssm:GetCommandInvocation` for result retrieval. Configure repository secrets `AWS_ROLE_ARN`, `AWS_REGION`, `EC2_INSTANCE_ID`.
9. Push to `main`; the workflow tests first, then executes the server deployment script via SSM. Confirm the workflow, HTTPS URL and task persistence after restart.

**Caution:** EC2 and EBS can incur charges. EBS root volumes may be deleted when terminating an instance depending on DeleteOnTermination settings. This is a single-instance student demo, not a high-availability production SaaS. Session cookies use SameSite=Lax and a same-origin Origin check, but a formal production security review, stronger CSRF controls, login rate limiting, monitoring and backups are still recommended.

## Demonstration checklist

- Show separate `frontend/` and `src/` directories and browser Network tab JSON requests.
- Register, log in, create/edit/complete/delete a task; demonstrate checklist progress and task statistics.
- Show automated test results (`npm test`) and GitHub Actions test/deploy jobs.
- Show EC2, persistent SQLite database path, HTTPS deployed URL and persistence after restart.
- Discuss design trade-off: SQLite on EBS avoids migration under deadline; PostgreSQL/RDS would be more scalable.

## Academic report note

Only describe AWS deployment, CI/CD and testing as **completed** after you have run and verified them. AI-generated code must be reviewed, tested and acknowledged according to your course guidance.
