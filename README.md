# Poker Arena Backend

A NestJS backend with JWT authentication, PostgreSQL database using Drizzle ORM, and mock Mailgun email service.

## Prerequisites

- Node.js 18+
- Docker and Docker Compose
- npm

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Set up environment variables

```bash
cp .env.example .env
```

Edit `.env` with your configuration:

```env
NODE_ENV=development
PORT=3000

DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USER=postgres
DATABASE_PASSWORD=postgres
DATABASE_NAME=poker_arena
DATABASE_URL=postgres://postgres:postgres@localhost:5432/poker_arena

JWT_SECRET=your-super-secret-jwt-key-change-in-production-min-32-chars
JWT_EXPIRES_IN=604800

CORS_ORIGIN=http://localhost:3000,http://localhost:5173,http://localhost:4200

MAILGUN_API_KEY=your-mailgun-api-key
MAILGUN_DOMAIN=your-mailgun-domain
MAILGUN_FROM=noreply@yourdomain.com
```

### 3. Start PostgreSQL

```bash
docker compose up -d
```

### 4. Push database schema

```bash
npm run db:push
```

### 5. Start the server

```bash
# Development
npm run start:dev

# Production
npm run build
npm run start:prod
```

The server runs on `http://localhost:3000`

## API Endpoints

All API endpoints are prefixed with `/api`. Health check endpoints are excluded from this prefix.

### Health Check

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Basic health status |
| `GET` | `/health/live` | Kubernetes liveness probe |
| `GET` | `/health/ready` | Kubernetes readiness probe (checks database) |

#### GET /health

```json
{
  "status": "ok",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "uptime": 123.456,
  "version": "0.0.1"
}
```

#### GET /health/ready

```json
{
  "status": "ok",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "uptime": 123.456,
  "version": "0.0.1",
  "checks": {
    "database": {
      "status": "ok",
      "responseTime": 5
    }
  }
}
```

### Authentication

#### Register a new user

```
POST /api/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response (201 Created):**

```json
{
  "accessToken": "eyJhbGci...",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "balance": "0.00",
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  }
}
```

**Validation:**

- `email`: Must be a valid email format
- `password`: Must be between 8-128 characters

---

#### Login

```
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response (200 OK):**

```json
{
  "accessToken": "eyJhbGci...",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "balance": "0.00",
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  }
}
```

---

#### Get user profile (Protected)

```
GET /api/auth/profile
Authorization: Bearer <access_token>
```

**Response (200 OK):**

```json
{
  "id": "uuid",
  "email": "user@example.com",
  "balance": "0.00",
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

**Response (401 Unauthorized):**

```json
{
  "message": "Unauthorized",
  "statusCode": 401
}
```

## Using with Postman

### 1. Health Check

- Method: `GET`
- URL: `http://localhost:3000/health`

### 2. Register

- Method: `POST`
- URL: `http://localhost:3000/api/auth/register`
- Body (raw JSON):

```json
{
  "email": "your@email.com",
  "password": "yourpassword"
}
```

### 3. Login

- Method: `POST`
- URL: `http://localhost:3000/api/auth/login`
- Body (raw JSON):

```json
{
  "email": "your@email.com",
  "password": "yourpassword"
}
```

### 4. Get Profile

- Method: `GET`
- URL: `http://localhost:3000/api/auth/profile`
- Authorization: Bearer Token
- Token: `<paste access token from login/register response>`

## Configuration

The application uses NestJS ConfigModule with environment validation. Configuration is loaded from:

1. `.env.local` (local overrides, git-ignored)
2. `.env` (default configuration)

### Configuration Structure

Access configuration in services using typed paths:

```typescript
// Inject ConfigService
constructor(private configService: ConfigService) {}

// Access configuration
const port = this.configService.get<number>('port');
const dbUrl = this.configService.get<string>('database.url');
const jwtSecret = this.configService.get<string>('jwt.secret');
const corsOrigins = this.configService.get<string[]>('cors.origin');
```

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `NODE_ENV` | Environment (development/production/test) | development |
| `PORT` | Server port | 3000 |
| `DATABASE_HOST` | PostgreSQL host | localhost |
| `DATABASE_PORT` | PostgreSQL port | 5432 |
| `DATABASE_USER` | PostgreSQL user | postgres |
| `DATABASE_PASSWORD` | PostgreSQL password | postgres |
| `DATABASE_NAME` | Database name | poker_arena |
| `DATABASE_URL` | Full database connection URL | - |
| `JWT_SECRET` | Secret key for JWT signing | - |
| `JWT_EXPIRES_IN` | JWT expiration in seconds | 604800 (7 days) |
| `CORS_ORIGIN` | Comma-separated allowed origins | http://localhost:3000 |
| `MAILGUN_API_KEY` | Mailgun API key | - |
| `MAILGUN_DOMAIN` | Mailgun domain | - |
| `MAILGUN_FROM` | Default sender email | - |

## Database Commands

```bash
# Generate migrations
npm run db:generate

# Apply migrations
npm run db:migrate

# Push schema directly (dev)
npm run db:push

# Open Drizzle Studio
npm run db:studio
```

## Running Tests

```bash
# Unit tests
npm run test

# Watch mode
npm run test:watch

# Coverage
npm run test:cov

# E2E tests
npm run test:e2e
```

## Project Structure

```
src/
├── auth/
│   ├── dto/
│   │   ├── auth-response.dto.ts
│   │   └── login.dto.ts
│   ├── guards/
│   │   ├── jwt-auth.guard.ts
│   │   └── local-auth.guard.ts
│   ├── strategies/
│   │   ├── jwt.strategy.ts
│   │   └── local.strategy.ts
│   ├── auth.controller.ts
│   ├── auth.controller.spec.ts
│   ├── auth.module.ts
│   ├── auth.service.ts
│   └── auth.service.spec.ts
├── config/
│   ├── configuration.ts
│   ├── env.validation.ts
│   └── index.ts
├── database/
│   ├── database.module.ts
│   └── schema.ts
├── health/
│   ├── health.controller.ts
│   ├── health.module.ts
│   └── index.ts
├── mail/
│   ├── mail.module.ts
│   └── mail.service.ts
├── users/
│   ├── dto/
│   │   ├── create-user.dto.ts
│   │   └── user-response.dto.ts
│   ├── users.module.ts
│   ├── users.service.ts
│   └── users.service.spec.ts
├── app.controller.ts
├── app.module.ts
├── app.service.ts
└── main.ts
```

## User Schema

| Field     | Type         | Description                       |
| --------- | ------------ | --------------------------------- |
| id        | UUID         | Primary key, auto-generated       |
| email     | VARCHAR(255) | Unique email address              |
| password  | VARCHAR(255) | Bcrypt hashed password            |
| balance   | DECIMAL      | User balance (default: 0.00)      |
| createdAt | TIMESTAMP    | Record creation timestamp         |
| updatedAt | TIMESTAMP    | Record last modification timestamp|
