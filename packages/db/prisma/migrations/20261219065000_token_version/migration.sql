-- Инвалидация всех refresh-токенов при смене пароля:
-- User.tokenVersion инкрементируется в reset-password, refresh-токены
-- несут версию в payload (claim v) и сверяются с БД в /auth/refresh.
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
