"use client";

import { createAuthClient } from "@neon/auth/next";

// Import this lazily: only people who use cloud sync should download it
export const authClient = createAuthClient();
