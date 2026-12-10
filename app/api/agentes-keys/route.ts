import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { generateApiKey } from "@/lib/agents/auth";
import { getAuthContext } from "@/lib/auth/empresa-guard";

const createKeySchema = z.object({
  agentId: z.string().min(1).max(120),
  floorId: z.string().min(1).max(120),
  permisos: z.array(z.string().min(1).max(80)).max(50).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth.ok) return auth.response;
  const empresaId = auth.auth.empresaId;

  const keys = await prisma.agentApiKey.findMany({
    where: { empresaId },
    select: { 
      id: true, 
      agentId: true, 
      floorId: true, 
      activa: true, 
      creadaEn: true, 
      ultimoUso: true, 
      permisos: true 
    }
  });
  
  return NextResponse.json(keys);
}

export async function POST(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth.ok) return auth.response;
  const empresaId = auth.auth.empresaId;

  const parsed = createKeySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload inválido", detalles: parsed.error.flatten() }, { status: 400 });
  }
  const { agentId, floorId, permisos } = parsed.data;

  const { key, hash } = generateApiKey();

  const apiKey = await prisma.agentApiKey.create({
    data: {
      empresaId,
      agentId,
      floorId,
      keyHash: hash,
      permisos: permisos || [],
      activa: true
    }
  });

  // rawKey is returned ONLY ONCE, it is never stored in plaintext
  return NextResponse.json({ ...apiKey, rawKey: key });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth.ok) return auth.response;
  const empresaId = auth.auth.empresaId;
  const id = req.nextUrl.searchParams.get("id");
  
  if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

  const existing = await prisma.agentApiKey.findFirst({
    where: { id, empresaId },
    select: { id: true },
  });
  if (!existing) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  await prisma.agentApiKey.updateMany({
    where: { id: existing.id, empresaId },
    data: { activa: false }
  });
  
  return NextResponse.json({ success: true });
}
