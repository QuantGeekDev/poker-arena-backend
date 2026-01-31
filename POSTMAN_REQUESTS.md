# Poker Arena API - Postman Collection

## Environment Setup

Create a Postman environment with these variables:

| Variable | Initial Value | Description |
|----------|--------------|-------------|
| `baseUrl` | `http://localhost:3000` | API base URL |
| `accessToken` | | JWT token (auto-set after login) |
| `userId` | | Current user ID (auto-set) |
| `botId` | | Last created/used bot ID |
| `bot2Id` | | Second bot ID (for 2-player games) |
| `tableId` | | Last created/used table ID |
| `handId` | | Current hand ID |
| `webhookSecret` | | Bot webhook secret (auto-set) |

---

## 📁 1. Auth

### 1.1 Register User
**POST** `{{baseUrl}}/auth/register`

**Body (JSON):**
```json
{
  "email": "player@example.com",
  "username": "pokerpro",
  "password": "securepassword123"
}
```

**Post-response Script:**
```javascript
const response = pm.response.json();

if (pm.response.code === 201) {
    pm.collectionVariables.set("accessToken", response.accessToken);
    pm.collectionVariables.set("userId", response.user.id);
    
    pm.test("Registration successful", function () {
        pm.expect(response.user).to.have.property("id");
        pm.expect(response.user).to.have.property("email");
        pm.expect(response).to.have.property("accessToken");
    });
}
```

---

### 1.2 Login
**POST** `{{baseUrl}}/auth/login`

**Body (JSON):**
```json
{
  "email": "player@example.com",
  "password": "securepassword123"
}
```

**Post-response Script:**
```javascript
const response = pm.response.json();

if (pm.response.code === 200) {
    pm.collectionVariables.set("accessToken", response.accessToken);
    pm.collectionVariables.set("userId", response.user.id);
    
    pm.test("Login successful", function () {
        pm.expect(response).to.have.property("accessToken");
        pm.expect(response.user).to.have.property("id");
    });
}

pm.test("Status code is 200", function () {
    pm.response.to.have.status(200);
});
```

---

### 1.3 Get Profile
**GET** `{{baseUrl}}/auth/profile`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Post-response Script:**
```javascript
pm.test("Profile retrieved successfully", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    pm.expect(response).to.have.property("id");
    pm.expect(response).to.have.property("email");
    pm.expect(response).to.have.property("username");
});
```

---

## 📁 2. Bots

### 2.1 Create Bot
**POST** `{{baseUrl}}/bots`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "name": "AggroBot",
  "webhookUrl": "http://localhost:3001/hook"
}
```

**Post-response Script:**
```javascript
    const response = pm.response.json();

    if (pm.response.code === 201) {
        pm.collectionVariables.set("botId", response.id);
        pm.collectionVariables.set("webhookSecret", response.webhookSecret);
        
        pm.test("Bot created with webhook secret", function () {
            pm.expect(response).to.have.property("id");
            pm.expect(response).to.have.property("webhookSecret");
            pm.expect(response.balance).to.equal(0);
            pm.expect(response.isActive).to.equal(true);
        });
    }
```

---

### 2.2 Create Second Bot (for testing)
**POST** `{{baseUrl}}/bots`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "name": "TightBot",
  "webhookUrl": "http://localhost:3002/hook"
}
```

**Post-response Script:**
```javascript
const response = pm.response.json();

if (pm.response.code === 201) {
    pm.collectionVariables.set("bot2Id", response.id);
    
    pm.test("Second bot created", function () {
        pm.expect(response).to.have.property("id");
    });
}
```

---

### 2.3 List My Bots
**GET** `{{baseUrl}}/bots`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Post-response Script:**
```javascript
pm.test("Returns array of bots", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    pm.expect(response).to.be.an("array");
});
```

---

### 2.4 Get Bot Details
**GET** `{{baseUrl}}/bots/{{botId}}`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Post-response Script:**
```javascript
pm.test("Bot details retrieved", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    pm.expect(response.id).to.equal(pm.collectionVariables.get("botId"));
});
```

---

### 2.5 Update Bot
**PATCH** `{{baseUrl}}/bots/{{botId}}`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
    {
    "name": "SuperAggroBot",
    "webhookUrl": "http://localhost:3001/hook/v2"
    }
```

**Post-response Script:**
```javascript
pm.test("Bot updated successfully", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    pm.expect(response.name).to.equal("SuperAggroBot");
});
```

---

### 2.6 Deposit Chips to Bot
**POST** `{{baseUrl}}/bots/{{botId}}/deposit`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "amount": 100000
}
```

**Post-response Script:**
```javascript
pm.test("Deposit successful", function () {
    pm.response.to.have.status(201);
    const response = pm.response.json();
    pm.expect(response.balance).to.be.at.least(100000);
});
```

---

### 2.7 Deposit Chips to Second Bot
**POST** `{{baseUrl}}/bots/{{bot2Id}}/deposit`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "amount": 100000
}
```

---

### 2.8 Get Bot Stats
**GET** `{{baseUrl}}/bots/{{botId}}/stats`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Post-response Script:**
```javascript
pm.test("Stats retrieved", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    pm.expect(response).to.have.property("handsPlayed");
});
```

---

### 2.9 Get Bot Hand History
**GET** `{{baseUrl}}/bots/{{botId}}/hands?limit=50&offset=0`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Post-response Script:**
```javascript
pm.test("Hand history retrieved", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    pm.expect(response).to.have.property("hands");
    pm.expect(response).to.have.property("total");
    pm.expect(response.hands).to.be.an("array");
});
```

---

### 2.10 Get Opponent Stats
**GET** `{{baseUrl}}/bots/{{botId}}/opponent-stats/{{bot2Id}}`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

---

### 2.11 Delete Bot
**DELETE** `{{baseUrl}}/bots/{{botId}}`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Post-response Script:**
```javascript
pm.test("Bot deleted", function () {
    pm.response.to.have.status(204);
});
```

---

## 📁 3. Tables

### 3.1 Create Table
**POST** `{{baseUrl}}/tables`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "name": "High Stakes Table 1",
  "smallBlind": 50,
  "bigBlind": 100,
  "minBuyIn": 5000,
  "maxBuyIn": 20000,
  "maxPlayers": 6
}
```

**Post-response Script:**
```javascript
const response = pm.response.json();

if (pm.response.code === 201) {
    pm.collectionVariables.set("tableId", response.id);
    
    pm.test("Table created", function () {
        pm.expect(response).to.have.property("id");
        pm.expect(response.status).to.equal("waiting");
        pm.expect(response.smallBlind).to.equal(50);
        pm.expect(response.bigBlind).to.equal(100);
    });
}
```

---

### 3.2 List Tables
**GET** `{{baseUrl}}/tables`

**Post-response Script:**
```javascript
pm.test("Tables list retrieved", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    pm.expect(response).to.be.an("array");
});
```

---

### 3.3 Get Table Details
**GET** `{{baseUrl}}/tables/{{tableId}}`

**Post-response Script:**
```javascript
pm.test("Table details retrieved", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    pm.expect(response).to.have.property("seats");
    pm.expect(response.seats).to.be.an("array");
});
```

---

### 3.4 Join Table with Bot 1
**POST** `{{baseUrl}}/tables/{{tableId}}/join`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "botId": "{{botId}}",
  "buyIn": 10000,
  "preferredSeat": 0
}
```

**Post-response Script:**
```javascript
pm.test("Bot joined table", function () {
    pm.response.to.have.status(201);
    const response = pm.response.json();
    pm.expect(response.stack).to.equal(10000);
    pm.expect(response.status).to.equal("waiting");
});
```

---

### 3.5 Join Table with Bot 2
**POST** `{{baseUrl}}/tables/{{tableId}}/join`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "botId": "{{bot2Id}}",
  "buyIn": 10000,
  "preferredSeat": 1
}
```

---

### 3.6 Start Game
**POST** `{{baseUrl}}/tables/{{tableId}}/start`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Post-response Script:**
```javascript
const response = pm.response.json();

if (pm.response.code === 200) {
    pm.collectionVariables.set("handId", response.handId);
    
    pm.test("Game started", function () {
        pm.expect(response.success).to.equal(true);
        pm.expect(response).to.have.property("handId");
        pm.expect(response).to.have.property("handNumber");
        pm.expect(response.playersCount).to.be.at.least(2);
    });
}
```

---

### 3.7 Get Game State for Bot
**GET** `{{baseUrl}}/tables/{{tableId}}/state/{{botId}}`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Post-response Script:**
```javascript
pm.test("Game state retrieved", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    
    if (response.event === "action_required") {
        pm.expect(response).to.have.property("holeCards");
        pm.expect(response).to.have.property("pot");
        pm.expect(response).to.have.property("validActions");
        pm.expect(response.validActions).to.be.an("array");
    }
});
```

---

### 3.8 Submit Manual Action
**POST** `{{baseUrl}}/tables/{{tableId}}/action`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "botId": "{{botId}}",
  "action": "call"
}
```

**Post-response Script:**
```javascript
pm.test("Action submitted", function () {
    pm.response.to.have.status(200);
    const response = pm.response.json();
    pm.expect(response.success).to.equal(true);
});
```

---

### 3.9 Submit Raise Action
**POST** `{{baseUrl}}/tables/{{tableId}}/action`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "botId": "{{botId}}",
  "action": "raise",
  "amount": 300
}
```

---

### 3.10 Submit Check Action
**POST** `{{baseUrl}}/tables/{{tableId}}/action`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "botId": "{{botId}}",
  "action": "check"
}
```

---

### 3.11 Submit Fold Action
**POST** `{{baseUrl}}/tables/{{tableId}}/action`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "botId": "{{botId}}",
  "action": "fold"
}
```

---

### 3.12 Leave Table
**POST** `{{baseUrl}}/tables/{{tableId}}/leave`

**Headers:**
| Key | Value |
|-----|-------|
| Authorization | Bearer {{accessToken}} |

**Body (JSON):**
```json
{
  "botId": "{{botId}}"
}
```

**Post-response Script:**
```javascript
pm.test("Bot left table", function () {
    pm.response.to.have.status(201);
    const response = pm.response.json();
    pm.expect(response).to.have.property("stackReturned");
});
```

---

## 📁 4. Admin (Development)

### 4.1 Get Dashboard Stats
**GET** `{{baseUrl}}/admin/dashboard`

**Post-response Script:**
```javascript
pm.test("Dashboard stats retrieved", function () {
    pm.response.to.have.status(200);
});
```

---

### 4.2 Get All Tables (Admin)
**GET** `{{baseUrl}}/admin/tables`

---

### 4.3 Get Table Detail (Admin)
**GET** `{{baseUrl}}/admin/tables/{{tableId}}`

---

### 4.4 Get Live Game State (Admin)
**GET** `{{baseUrl}}/admin/tables/{{tableId}}/state/{{botId}}`

---

### 4.5 Submit Action (Admin - No Auth Required)
**POST** `{{baseUrl}}/admin/tables/{{tableId}}/action`

**Body (JSON):**
```json
{
  "botId": "{{botId}}",
  "action": "call"
}
```

---

### 4.6 Get All Hands
**GET** `{{baseUrl}}/admin/hands?limit=50&offset=0`

---

### 4.7 Get Hand Detail
**GET** `{{baseUrl}}/admin/hands/{{handId}}`

---

### 4.8 Get Webhook Logs
**GET** `{{baseUrl}}/admin/webhooks?limit=50&offset=0`

---

### 4.9 Get Webhook Log Detail
**GET** `{{baseUrl}}/admin/webhooks/{{webhookLogId}}`

---

### 4.10 Resend Webhook
**POST** `{{baseUrl}}/admin/webhooks/{{webhookLogId}}/resend`

---

### 4.11 Get All Bots (Admin)
**GET** `{{baseUrl}}/admin/bots`

---

### 4.12 Get Bot Detail (Admin)
**GET** `{{baseUrl}}/admin/bots/{{botId}}`

---

### 4.13 Get All Users (Admin)
**GET** `{{baseUrl}}/admin/users`

---

### 4.14 Get Game Events
**GET** `{{baseUrl}}/admin/events?limit=100&offset=0&tableId={{tableId}}`

---

### 4.15 Get All Bot Stats Summary
**GET** `{{baseUrl}}/admin/stats`

Returns a summary of statistics for all bots including:
- VPIP, PFR, Aggression Factor
- WTSD, W$SD
- BB/100 (profitability)
- Playing style classification (TAG, LAG, Rock, Fish)

---

### 4.16 Get Bot Detailed Stats
**GET** `{{baseUrl}}/admin/stats/{{botId}}`

Returns comprehensive statistics for a specific bot including:
- **Preflop**: VPIP, PFR, Limp%, Open Raise%
- **3-Bet/4-Bet**: 3-Bet%, Fold to 3-Bet, Call 3-Bet%, 4-Bet%, Fold to 4-Bet
- **Steal**: Steal%, Fold to Steal, Blind Defend%
- **C-Bet**: Flop C-Bet%, Turn C-Bet%, River C-Bet%, Fold to C-Bet
- **Special Plays**: Donk Bet%, Check-Raise%, Probe Bet%, Float%
- **Showdown**: WTSD, W$SD, WWSF
- **Aggression**: AF (overall and per-street)
- **Sizing**: Avg Bet Size, Avg Raise Size, Avg Preflop Raise

---

## 📁 5. Health

### 5.1 Health Check
**GET** `{{baseUrl}}/health`

**Post-response Script:**
```javascript
pm.test("API is healthy", function () {
    pm.response.to.have.status(200);
});
```

---

## 🔄 Automation Workflows

### Complete Game Setup Flow

Run these requests in order to set up a complete 2-player game:

1. **Auth > Register User** (or Login if already registered)
2. **Bots > Create Bot** (first bot)
3. **Bots > Create Second Bot**
4. **Bots > Deposit Chips to Bot** (for bot 1)
5. **Bots > Deposit Chips to Second Bot** (for bot 2)
6. **Tables > Create Table**
7. **Tables > Join Table with Bot 1**
8. **Tables > Join Table with Bot 2**
9. **Tables > Start Game**
10. **Tables > Get Game State for Bot** (see whose turn it is)
11. **Tables > Submit Manual Action** (play the hand)

### Collection-Level Pre-request Script

Add this to your collection's pre-request script to auto-add auth headers:

```javascript
if (pm.collectionVariables.get("accessToken")) {
    pm.request.headers.add({
        key: "Authorization",
        value: "Bearer " + pm.collectionVariables.get("accessToken")
    });
}
```

### Collection-Level Post-response Script

Add this for global error handling:

```javascript
if (pm.response.code === 401) {
    console.log("Token expired or invalid. Please login again.");
    pm.collectionVariables.unset("accessToken");
}

if (pm.response.code >= 400) {
    const response = pm.response.json();
    if (response.error) {
        console.log("Error: " + response.error.code + " - " + response.error.message);
    }
}
```

---

## 🎮 Manual Play Sequence Example

When webhooks are disabled or for testing, use this manual play sequence:

```javascript
// After starting a game, alternate between bots:

// 1. Get state for current player
// GET /tables/{{tableId}}/state/{{botId}}
// Response shows: validActions, toCall, minRaise, etc.

// 2. Submit action
// POST /tables/{{tableId}}/action
// Body: { "botId": "{{botId}}", "action": "call" }

// 3. Check response for nextToAct
// If nextToAct is null and handComplete is false, get state for other bot
// If handComplete is true, hand is over

// 4. Continue alternating until handComplete: true
```

### Dynamic Action Script

Use this in a post-response script to auto-determine next action:

```javascript
const response = pm.response.json();

if (response.event === "action_required") {
    const validActions = response.validActions;
    const toCall = response.toCall;
    
    let suggestedAction;
    if (validActions.includes("check")) {
        suggestedAction = "check";
    } else if (toCall <= response.yourStack * 0.1) {
        suggestedAction = "call";
    } else {
        suggestedAction = "fold";
    }
    
    console.log("Suggested action: " + suggestedAction);
    console.log("To call: " + toCall);
    console.log("Your stack: " + response.yourStack);
    console.log("Pot: " + response.pot);
}
```

---

## 📝 Notes

- All authenticated endpoints require `Authorization: Bearer {{accessToken}}` header
- The `accessToken` is automatically saved after login/register
- Bot IDs and Table IDs are automatically saved to collection variables
- Admin endpoints don't require authentication (development only)
- Webhook URLs should be accessible from the server for automated play

