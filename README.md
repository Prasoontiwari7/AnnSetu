<div align="center">

# 🍲 AnnSetu
### *Bridging Festive Abundance with Community Need — in Real Time.*

**An AWS Serverless Food Surplus Rescue Platform built for speed, dignity, and zero waste.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-annsetu.amplify.app-e86a33?style=for-the-badge&logo=awsamplify&logoColor=white)](https://annsetu.amplify.app/)
[![AWS Region](https://img.shields.io/badge/AWS-Mumbai%20(ap--south--1)-232F3E?style=for-the-badge&logo=amazonaws&logoColor=white)](https://aws.amazon.com/)
[![Serverless](https://img.shields.io/badge/Architecture-Serverless%20(SAM)-FF9900?style=for-the-badge&logo=awslambda&logoColor=white)](https://aws.amazon.com/serverless/)
[![React](https://img.shields.io/badge/Frontend-React%20%2B%20Leaflet-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)

</div>

---

## 🌟 The Problem We Couldn't Ignore

During festivals, weddings, and community gatherings across India, **tonnes of freshly cooked, wholesome food go to waste** simply because there is no fast, trusted way to connect surplus kitchens with nearby shelters and volunteers before the food loses its safe consumption window.

By the time a phone call is made or a WhatsApp message is forwarded, the window closes.

**AnnSetu** (meaning *"Food Bridge"*) turns that chaotic gap into a **real-time, serverless rescue pipeline**. Donors post surplus in seconds, volunteers and NGOs get instant plain-English alerts, routes are calculated live on an interactive map, and deliveries are tracked end-to-end—so food reaches people, not landfills.

---

## 🎥 See AnnSetu in Action

> *Replace the placeholder paths below with your recorded `.gif` files (e.g., inside `docs/media/`) before final submission.*

| Workflow | Preview |
| :--- | :--- |
| **1. Post Surplus Donation**<br>Donor logs food type, safe window, and exact pickup location with instant geocoding. | ![Post Donation GIF](docs/media/01-post-donation.gif) |
| **2. Role-Based Feed & Instant Claim**<br>Volunteers filter `OPEN`, `CLAIMED`, and `DELIVERED` donations and claim a pickup in one click. | ![Claim Donation GIF](docs/media/02-claim-workflow.gif) |
| **3. Live Route & GPS Tracking**<br>Interactive Leaflet street map powered by AWS Location Service routes + live pulsing volunteer pin. | ![Live Tracking GIF](docs/media/03-live-tracking-map.gif) |
| **4. Plain-English Email Alerts**<br>Automated AWS SNS notifications delivered cleanly to subscribers at every stage of the rescue. | ![Notifications Preview](docs/media/04-notifications.png) |

---

## ✨ Key Features

- **🔐 Role-Based Authentication (Amazon Cognito)** — Seamless sign-up and sign-in flows tailored for Donors, Volunteers, and NGOs with status-tab filtering (`ALL`, `OPEN`, `CLAIMED`, `DELIVERED`).
- **🗺️ Live Commute Routing (AWS Location Service + Leaflet)** — Real-time route calculation across Car, Two-wheeler, and Walking modes, plotted directly over interactive OpenStreetMap street tiles (dark-mode styled to match the app).
- **📍 Live Volunteer GPS Sharing** — Claimants can toggle live location broadcasting (`watchPosition` throttled to ~12s) persisted cleanly as `Decimal` coordinates in DynamoDB and auto-polled every 15s on the map.
- **🔔 Human-Readable Alerts (Amazon SNS)** — Clean, plain-English email notifications for new donations and claims so NGOs and volunteers can act immediately without parsing raw JSON.
- **⚡ 100% Serverless & Zero-Idle-Cost** — Deployed via AWS SAM in `ap-south-1` (Mumbai) with AWS Amplify hosting the React frontend.

---

## 🏗️ System Architecture

```text
┌─────────────────────┐        HTTPS         ┌──────────────────────────┐
│   React + Leaflet   │ ───────────────────▶ │   Amazon API Gateway     │
│  (AWS Amplify Host) │                      │   (HTTP API)             │
└─────────────────────┘                      └────────────┬─────────────┘
          │                                               │
          │ Auth (JWT)                                    ▼
          ▼                                  ┌──────────────────────────┐
┌─────────────────────┐                      │   AWS Lambda (Python)    │
│   Amazon Cognito    │                      │  • create / list / claim │
│   User Pool         │                      │  • deliver / update_loc  │
└─────────────────────┘                      └──────┬──────────┬────────┘
                                                    │          │
                         ┌──────────────────────────┘          └──────────────────────┐
                         ▼                                                            ▼
           ┌──────────────────────────┐                                 ┌──────────────────────────┐
           │     Amazon DynamoDB      │                                 │  Amazon Location Service │
           │  (Decimal GPS & Status)  │                                 │  & Amazon SNS Alerts     │
           └──────────────────────────┘                                 └──────────────────────────┘
```

### Live Endpoints (`ap-south-1`)
- **Frontend:** `https://annsetu.amplify.app/`
- **API Gateway:** `https://rl5xwbopd5.execute-api.ap-south-1.amazonaws.com/`
- **Cognito User Pool:** `ap-south-1_DCsbNJxHj`

---

## 🛠️ Tech Stack

- **Frontend:** React, Vite, Leaflet, OpenStreetMap tiles, custom CSS design system
- **Backend:** AWS SAM, Python 3.x AWS Lambda, Amazon API Gateway (HTTP API)
- **Database:** Amazon DynamoDB (with `Decimal`-serialized GPS coordinates)
- **Auth & Messaging:** Amazon Cognito, Amazon SNS
- **Maps & Routing:** Amazon Location Service (`Car` / `Two-wheeler` / `Walking` route calculation & geocoding)
- **Hosting & CI/CD:** AWS Amplify (auto-builds on push to `main`)

---

## 🤖 AI & Design Tools Used

We believe in building transparently and using every modern tool to move faster and learn deeper:

- **GLM (`openrouter/free`)** — Assisted with code generation, debugging backend Lambda handlers, and iterating on React components.
- **Grok** — Helped troubleshoot tricky edge cases and brainstorm quick fixes during late-night sprints.
- **Figma** — Used by our teammates for early UI/UX exploration, layout inspiration, and visual direction.
- **AWS Free Tier & Serverless Stack** — Powered our entire backend, auth, location routing, and hosting infrastructure.

---

## 🚀 Running Locally

### Frontend
```bash
cd frontend
npm install
npm run dev
```

### Build for Production
```bash
cd frontend
npm run build
```

### Backend (AWS SAM)
```bash
cd backend
sam build
sam deploy
```

---

## 🏆 Challenges We Overcame

- **Location Service Travel Modes:** Resolved `ValidationException` by mapping Two-wheeler/Motorcycle modes cleanly to AWS Location Service's supported `Car` routing profile.
- **DynamoDB Float Serialization:** Eliminated runtime `TypeError` crashes in `update_location.py` by serializing incoming GPS coordinates into `Decimal` objects.
- **Zero-Key Interactive Maps:** Replaced our initial blank SVG route box with a full Leaflet map using OpenStreetMap tiles (plus a custom dark-mode CSS filter) so anyone can use the map without API key walls.
- **Readable Notifications:** Built `backend/src/notifications.py` to turn raw SNS JSON payloads into clean, actionable plain-English alerts.

---

## 🔮 What's Next

- **AI Surplus Categorization & Spoilage Triage** via Amazon Bedrock Converse (pending AWS account verification clearance).
- **Plain-English Live Location Alert Formatting** to match our donation posted and claimed email templates.
- **NGO Capacity Matching** so large wedding surpluses are automatically routed to shelters with matching meal capacity.
- **Mobile PWA Support** for one-tap volunteer pickup confirmation on the go.

---

## ❤️ Built With Passion

Every line of code in **AnnSetu** was built with one goal: making sure good food never goes to waste when someone nearby needs a meal. If this project inspires you, give it a ⭐ and feel free to open an issue or PR!

Made with ❤️ by [Prasoon Tiwari](https://github.com/Prasoontiwari7), [Raghav Pandey](https://github.com/CommanderRag), [Pranjal Sharma](https://github.com/Pranjal-102/)