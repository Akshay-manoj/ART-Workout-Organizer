import { getAuth } from "@/lib/server/auth";

type Context = { params: Promise<{ path: string[] }> };

function handle(method: "GET" | "POST") {
  return async (request: Request, context: Context): Promise<Response> => {
    const auth = getAuth();
    if (!auth) return Response.json({ error: "Cloud sync is not configured." }, { status: 503 });
    return auth.handler()[method](request, context);
  };
}

export const GET = handle("GET");
export const POST = handle("POST");
