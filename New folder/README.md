# Minecraft 24/7 Player Bot & Web Dashboard

A premium Node.js-based headless Minecraft player bot with a stunning glassmorphic web dashboard interface. It runs completely headlessly in the cloud and features:
- **Auto-Reconnection**: Automatically attempts to rejoin the server if it goes offline or disconnects.
- **Auto-Login & Register**: Bypasses auth plugins on cracked/offline servers by running `/register` and `/login` automatically.
- **Player AI Behavior**:
  - **Auto-Combat**: Scans for nearby hostile mobs, equips weapons from its inventory, and attacks them.
  - **Random Movement**: Walks around, jumps, and rotates to simulate human players.
  - **Auto-Eating**: Automatically consumes food from inventory when hunger drops.
- **Live Terminal & Chat**: View game logs and send in-game chat or commands in real time.
- **Active Effects Viewer**: Displays current potion effects on the bot with duration countdowns.

---

## 🛠️ Local Installation & Running

1. **Prerequisites**: Make sure you have [Node.js](https://nodejs.org/) installed (v18 or higher recommended).
2. **Open Terminal**: Navigate to the `mc-bot` folder:
   ```bash
   cd mc-bot
   ```
3. **Install Dependencies**:
   ```bash
   npm install
   ```
4. **Start the App**:
   ```bash
   npm start
   ```
5. **Open Dashboard**: Visit `http://localhost:3000` in your web browser.

---

## 🚀 Pushing to GitHub & Deploying to Railway

Since you want to host this bot 24/7, here are the step-by-step instructions to upload it to **GitHub** and then deploy to **Railway**.

### Step 1: Push the `mc-bot` Folder to GitHub
1. Open a terminal or Git Bash inside the `mc-bot` directory.
2. Initialize a new Git repository:
   ```bash
   git init
   ```
3. Add all files to the staging area:
   ```bash
   git add .
   ```
   *(Note: The included `.gitignore` will automatically prevent uploading your passwords and `node_modules`.)*
4. Commit the files:
   ```bash
   git commit -m "Initialize Minecraft 24/7 Bot Dashboard"
   ```
5. Create a new repository on [GitHub](https://github.com/) (e.g., named `minecraft-247-bot`), leave it empty, and copy its repository URL.
6. Link your local project to your GitHub repository and rename your default branch:
   ```bash
   git branch -M main
   git remote add origin <YOUR_GITHUB_REPO_URL>
   ```
7. Push the files to GitHub:
   ```bash
   git push -u origin main
   ```

### Step 2: Deploy to Railway
1. Go to [Railway.app](https://railway.app/) and sign in with your GitHub account.
2. Click on **+ New Project**.
3. Select **Deploy from GitHub repo** and choose your `minecraft-247-bot` repository.
4. Railway will automatically detect that this is a Node.js project. It will run `npm install` and start the server using the `npm start` command.
5. Once deployed, go to the project settings in Railway, find the **Networking** section, and click **Generate Domain** to get a public URL for your web dashboard.
6. Open that URL, go to the **Configuration** tab, enter your Minecraft server IP (and password if needed), and click **Save Settings & Connect Bot**.
7. The bot will now run **24/7**! If the Minecraft server restarts, the bot will automatically detect it and loop reconnection attempts every 10 seconds until the server is back online.
