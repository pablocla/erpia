"use client"

/** G-03 — Pide el PIN de un supervisor (y el motivo) cuando el descuento supera el tope del cajero. */
import { useEffect, useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"

export function SupervisorPinDialog({
  open,
  descuentoPct,
  maxPct,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean
  descuentoPct?: number
  maxPct?: number
  error?: string
  onConfirm: (pin: string, motivo: string) => void
  onCancel: () => void
}) {
  const [pin, setPin] = useState("")
  const [motivo, setMotivo] = useState("")

  useEffect(() => {
    if (open) setPin("")
  }, [open])

  const valido = /^\d{4,6}$/.test(pin) && motivo.trim().length >= 3

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="sm:max-w-[380px]">
        <DialogHeader>
          <DialogTitle>Autorización de supervisor</DialogTitle>
          <DialogDescription>
            {descuentoPct != null && maxPct != null
              ? `El descuento de ${descuentoPct}% supera tu tope de ${maxPct}%. Pedile el PIN a un dueño o gerente.`
              : "Este descuento necesita el PIN de un dueño o gerente."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (valido) onConfirm(pin, motivo.trim())
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="sup-pin">PIN de supervisor</Label>
            <Input
              id="sup-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-motivo">Motivo del descuento</Label>
            <Input id="sup-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Cliente frecuente, producto dañado…" />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
              Cancelar
            </Button>
            <Button type="submit" className="flex-1" disabled={!valido}>
              Autorizar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
