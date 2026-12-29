# Microsoft Entra ID setup

**For:** the project owner, who configures the App Registration in the ClickIDF tenant.
**When:** before testing Step 3 (sign-in). It takes about 15 minutes.
**Checked against:** Microsoft Learn pages updated December 2026 (links at the end). Microsoft occasionally renames portal labels; if a label differs slightly, look for the closest match.

## What this sets up, and why

ChessDaily signs users in with their Click account and gives the backend a way to check who is calling it and whether they are an Admin.

```
Browser (MSAL)                         Microsoft Entra ID                  Backend
   │ 1. sign-in redirect ───────────────────►│                                 │
   │◄─────────────── 2. access token ────────┤                                 │
   │ 3. GET /api/me   Authorization: Bearer <token> ──────────────────────────►│
   │                                         │◄── 4. public signing keys ──────┤ (cached)
   │◄──────────────────────────── 5. response (after checking signature,     ─┤
                                                 issuer, audience, tenant, scope, roles)
```

**Design decisions** (from [architecture.md](architecture.md#5-backend-architecture)):

- **One App Registration** plays two roles. It is the **single-page application** that signs users in, and the **API** that the tokens are issued for. Microsoft also supports two separate registrations, one for the SPA and one for the API. That adds a second set of IDs and permissions but gives our app no benefit.
- **No client secret or certificate.** A single-page app is a *public client*: any secret shipped to a browser would be visible to everyone. The sign-in uses the Authorization Code flow with PKCE, which needs no secret. The backend only *verifies* tokens with Microsoft's public keys, so it does not need one either. **Do not create a client secret.**
- **Single tenant:** only ClickIDF accounts can sign in. The backend also checks the token's tenant ID (`tid`).
- **Roles:** one App Role, `Admin`. Every signed-in user without it is a normal User, so there is no "User" role to assign.

## What you need

- An account in the ClickIDF tenant that can create App Registrations (you can).
- To assign the `Admin` role: you must be an **owner** of the app (the creator usually is), or have a role such as Cloud Application Administrator.
- Possibly a tenant administrator, for one consent step (see step 5).

## Step 1: Register the application

1. Open the Microsoft Entra admin center: <https://entra.microsoft.com>.
2. Go to **Entra ID** → **App registrations** → **New registration**.
3. Fill in:
   - **Name:** `ChessDaily`
   - **Supported account types:** **Single tenant only - ClickIDF** (the exact text shows your tenant's name).
4. Select **Register**.
5. On the app's **Overview** page, copy two values. You will need them later; neither is secret:
   - **Application (client) ID**
   - **Directory (tenant) ID**
6. Under **Manage** → **Owners**, check that your account is listed. If it is not, select **Add owners** and add yourself.

## Step 2: Add the redirect URI (where Entra sends the user back after sign-in)

1. In the app, go to **Manage** → **Authentication**.
2. On the **Redirect URI configuration** tab, select **Add Redirect URI**.
3. Choose the **Single-page application** platform tile. This matters: it enables the PKCE flow without a secret. A "Web" platform would not work.
4. Enter exactly: `http://localhost:8080/`. Include the trailing `/`: the frontend sends exactly this value, and Entra compares them character by character.
5. Select **Configure**.

Plain `http` is accepted only for `localhost`. The AWS address (`https://<distribution>.cloudfront.net/`) is added later; see [Later: AWS](#later-add-the-aws-address).

## Step 3: Request v2 access tokens (required)

The backend accepts only **v2.0** access tokens. It checks the issuer `https://login.microsoftonline.com/<tenant-id>/v2.0`, and that the audience is the client ID. By default, a new registration issues **v1.0** tokens (issuer `https://sts.windows.net/<tenant-id>/`), which the backend would reject with 401.

1. In the app, go to **Manage** → **Manifest**.
2. Find `"requestedAccessTokenVersion"` inside the `"api"` section. Its default is `null`, which means version 1.
3. Change it to `2`:
   ```json
   "api": {
     ...
     "requestedAccessTokenVersion": 2,
     ...
   }
   ```
4. Select **Save**.

## Step 4: Expose the API and its scope

A *scope* is a named permission that the frontend asks for on the user's behalf. The access token is issued for this scope.

1. In the app, go to **Manage** → **Expose an API**.
2. Next to **Application ID URI**, select **Add**, keep the suggested value `api://<application-client-id>`, and select **Save**. Keep this default: the frontend builds the scope name from the client ID.
3. Select **Add a scope** and fill in:

   | Field | Value |
   |---|---|
   | Scope name | `access_as_user` |
   | Who can consent | **Admins and users** (if your tenant allows user consent; otherwise **Admins only**) |
   | Admin consent display name | `Access ChessDaily as the signed-in user` |
   | Admin consent description | `Allows ChessDaily to call its API on behalf of the signed-in user.` |
   | User consent display name | `Access ChessDaily as you` |
   | User consent description | `Allows ChessDaily to call its API on your behalf.` |
   | State | **Enabled** |

4. Select **Add scope**. The full scope is now `api://<application-client-id>/access_as_user`.

## Step 5: Consent: let the app use its own API without a prompt

Each user must consent to the scope once, unless an administrator consents for the whole tenant.

1. In the app, go to **Manage** → **API permissions** → **Add a permission** → **My APIs** tab → **ChessDaily**.
2. Choose **Delegated permissions**, tick `access_as_user`, and select **Add permissions**. The default `Microsoft Graph` → `User.Read` permission can stay.
3. If you see **Grant admin consent for ClickIDF**, select it and confirm. The status then shows a green check.

If you cannot grant admin consent, there are two cases:
- **The tenant allows user consent:** each user sees a one-time consent prompt at first sign-in. That is fine for this project.
- **It does not:** ask a tenant administrator to select **Grant admin consent for ClickIDF** on this page. Sign-in fails with error `AADSTS65001` until then.

## Step 6: Create the Admin app role

1. In the app, go to **Manage** → **App roles** → **Create app role**.
2. Fill in:

   | Field | Value |
   |---|---|
   | Display name | `Admin` |
   | Allowed member types | **Users/Groups** |
   | Value | `Admin`, exactly this; it is the text the backend looks for in the token's `roles` claim (`ENTRA_ADMIN_ROLE`) |
   | Description | `Can replace today's daily puzzles.` |
   | Do you want to enable this app role? | ticked |

3. Select **Apply**.

## Step 7: Assign the Admin role

1. Go to **Entra ID** → **Enterprise apps** → **All applications** and open **ChessDaily**. This is the same app, as it appears in your tenant.
2. Under **Manage** → **Users and groups**, select **Add user/group** (or **Add user**).
3. Under **Users**, select yourself (and any other admins), then **Select**.
4. Under **Select a role**, choose **Admin**, then **Select**.
5. Select **Assign**.

Notes:
- **Assign individual users.** Assigning a *group* requires a Microsoft Entra ID P1 or P2 license, and nested groups are not supported.
- **Keep sign-in open to everyone in the tenant.** Under **Manage** → **Properties**, leave **Assignment required?** set to **No**. With **Yes**, only users listed under *Users and groups* could sign in, and normal Users have no role to be listed with.
- **Role changes apply at the next token.** The role appears in the access token only after the next sign-in, or after the old token expires (about an hour). To see a change immediately, sign out and sign in again.

## Step 8: Send the values

Send these two values, or put them in `.env` yourself once Step 3 adds the variables to `.env.example`. They identify the app but are **not secrets**: they also appear in the browser.

| Value | Where to find it | Will be used as |
|---|---|---|
| Directory (tenant) ID | App → Overview | `ENTRA_TENANT_ID` |
| Application (client) ID | App → Overview | `ENTRA_CLIENT_ID` |

These are derived from them, so you don't need to copy them:

| Value | Derived as |
|---|---|
| API scope requested by the frontend | `api://<client-id>/access_as_user` |
| Expected token audience (`aud`) | `<client-id>` |
| Expected token issuer (`iss`) | `https://login.microsoftonline.com/<tenant-id>/v2.0` |
| Admin role value | `Admin` |

## Summary checklist

- [ ] Single-tenant registration `ChessDaily`; you are an owner
- [ ] SPA redirect URI `http://localhost:8080/`
- [ ] Manifest: `"requestedAccessTokenVersion": 2`
- [ ] Application ID URI `api://<client-id>`, scope `access_as_user` enabled
- [ ] API permission `access_as_user` added; admin consent granted (or user consent allowed)
- [ ] App role `Admin` (value `Admin`), enabled
- [ ] You are assigned the Admin role (Enterprise apps → Users and groups)
- [ ] Assignment required? = No
- [ ] **No** client secret or certificate created
- [ ] Tenant ID and client ID sent

## How the app uses this (implemented in Step 3)

- **Frontend (MSAL):**
  - Signs in with the redirect flow, requesting `openid profile api://<client-id>/access_as_user`.
  - The `profile` scope is required: without it Entra leaves the `name`, `oid` and `tid` claims out of the access token.
  - Tokens are kept in `sessionStorage`, so closing the tab signs the user out of ChessDaily.
- **Backend (`jose`):** for every protected request:
  - Verifies the token's signature with the tenant's public keys (downloaded from `login.microsoftonline.com` and cached).
  - Checks expiry, issuer, audience, `tid`, and that `scp` contains `access_as_user`.
  - Reads the identity from `oid`, the display name from `name`, and roles from `roles`.
  - Admin endpoints require `Admin` in `roles`.
- **Network:** the backend needs outbound HTTPS to `login.microsoftonline.com`. Locally that is your internet connection; in AWS it goes through the egress VPC.

## Later: add the AWS address

When the CloudFront distribution exists, repeat **Step 2** with `https://<distribution>.cloudfront.net/`, including the trailing `/`. The same registration then serves both local development and AWS; nothing else changes.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `AADSTS50011` (redirect URI mismatch) | The URI in Step 2 differs from the one the app sends, often only by the trailing `/` or `http` vs `https`. |
| `AADSTS65001` (consent required) | Nobody has consented to `access_as_user`. See Step 5. |
| `AADSTS700016` (application not found) | Wrong client ID or tenant ID in `.env`. |
| API returns 401 and the backend log says the issuer is invalid | The token is v1 (`iss` = `https://sts.windows.net/...`). Do Step 3, then sign out and in again. |
| Signed in, but not treated as Admin | The role is not assigned (Step 7), or the token predates the assignment: sign out and sign in again. |
| A colleague cannot sign in | **Assignment required?** is **Yes** (Step 7 notes), or they are not in the ClickIDF tenant. |

To look inside a token while debugging, use the backend's `GET /api/me`, which shows the identity and roles the backend accepted. Never paste access tokens into chats, tickets or unknown websites. Anyone holding a token can call the API as you until it expires.

## Sources (Microsoft Learn)

- [Register an application](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)
- [Add a redirect URI](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri) · [SPA app registration](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-spa-app-registration)
- [Expose a web API](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-configure-app-expose-web-apis)
- [App roles](https://learn.microsoft.com/en-us/entra/identity-platform/howto-add-app-roles-in-apps) · [Assign users and groups](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/assign-user-or-group-access-portal)
- [App manifest (Microsoft Graph format)](https://learn.microsoft.com/en-us/entra/identity-platform/reference-microsoft-graph-app-manifest): `api.requestedAccessTokenVersion`
- [Access token claims](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference): `aud` is the client ID in v2 tokens; `name`, `oid` and `tid` need the `profile` scope
- [Auth code flow with PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow): SPAs must not use secrets
