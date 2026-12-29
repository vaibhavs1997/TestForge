# Vercel previews

Vercel builds the React frontend from the repository root using vercel.json. Connect the GitHub repository to a Vercel project named qualyntra. Push a branch or open a pull request to create a preview URL.

## Connect the application

Run the backend Docker image on a host with persistent storage and an HTTPS endpoint. Use a dedicated preview deployment and database for testing. Follow the existing deployment and storage instructions in this repository. The Docker Compose services continue to work locally and on a container host.

In Vercel project settings, set VITE_API_URL for Preview to the public backend API URL, for example https://api-preview.example.com/api. This value is public and is included in the browser bundle. Set it separately for Production if needed. Redeploy after changing it.

Configure the backend CORS_ORIGIN with the exact HTTPS Vercel preview origin. The backend accepts a comma-separated list of explicit origins. Each new preview URL may require adding its origin and restarting the backend. Use a stable preview alias when available. Set production authentication and secret-store keys on the backend only. Keep credentials out of VITE variables.

Without VITE_API_URL the deployment shows a setup notice and provides a visual preview. Sign-in, persistence and execution require the connected backend. Vercel serves the frontend and handles client-side routes. The existing Docker backend uses persistent storage and background jobs, so it needs a suitable container host. Vercel container functions have runtime and storage limits.

## Verify

Open the Vercel preview URL, sign in, create a project and run a test. Check the browser network panel for successful API requests and verify the project survives a backend restart. If requests fail, check the API URL, HTTPS certificate, CORS configuration and backend readiness.
