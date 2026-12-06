import { describe, it, expect } from "vitest"
import forge from "node-forge"
import {
  generateAfipCsrAndKey,
  verifyCertMatchesPrivateKey,
} from "@/lib/afip/cert-utils"
import { parseAfipQr } from "@/lib/afip/qr-afip-parser"

function buildSelfSignedCertFromKeyPem(keyPem: string): string {
  const privateKey = forge.pki.privateKeyFromPem(keyPem)
  // Derive public key from RSA private key (n, e)
  const rsaPriv = privateKey as forge.pki.rsa.PrivateKey
  const publicKey = forge.pki.setRsaPublicKey(rsaPriv.n, rsaPriv.e)

  const cert = forge.pki.createCertificate()
  cert.publicKey = publicKey
  cert.serialNumber = "01"
  cert.validity.notBefore = new Date()
  cert.validity.notAfter = new Date(Date.now() + 365 * 86_400_000)
  const attrs = [{ name: "commonName", value: "TestARCA" }]
  cert.setSubject(attrs)
  cert.setIssuer(attrs)
  cert.sign(privateKey, forge.md.sha256.create())
  return forge.pki.certificateToPem(cert)
}

describe("ARCA Self-Service (CSR + Key verification + QR AFIP)", () => {
  it("generateAfipCsrAndKey genera CSR X.509 válido con serialNumber CUIT", () => {
    const res = generateAfipCsrAndKey({
      cuit: "30-71234567-9",
      razonSocial: "Comercio Test S.R.L.",
      alias: "ClaverPOS",
    })

    expect(res.cuitClean).toBe("30712345679")
    expect(res.csrPem).toContain("BEGIN CERTIFICATE REQUEST")
    expect(res.keyPem).toContain("BEGIN PRIVATE KEY")

    const csr = forge.pki.certificationRequestFromPem(res.csrPem)
    expect(csr.verify()).toBe(true)

    const serialField = csr.subject.attributes.find((a) => a.name === "serialNumber")
    expect(serialField?.value).toBe("CUIT 30712345679")
  })

  it("verifyCertMatchesPrivateKey valida coincidencia y rechaza otra clave", () => {
    const first = generateAfipCsrAndKey({
      cuit: "20123456789",
      razonSocial: "Uno",
    })
    const second = generateAfipCsrAndKey({
      cuit: "20123456789",
      razonSocial: "Dos",
    })

    const certPem = buildSelfSignedCertFromKeyPem(first.keyPem)

    expect(verifyCertMatchesPrivateKey(certPem, first.keyBase64)).toBe(true)
    expect(verifyCertMatchesPrivateKey(certPem, second.keyBase64)).toBe(false)
  })

  it("parseAfipQr decodifica URL oficial AFIP/ARCA correctamente", () => {
    const sample = {
      ver: 1,
      fecha: "2026-12-01",
      cuit: 30712345679,
      ptoVta: 5,
      tipoCmp: 1,
      nroCmp: 428,
      importe: 145200.5,
      moneda: "PES",
      ctz: 1,
      tipoDocRec: 80,
      nroDocRec: 20111222334,
      tipoCodAut: "E",
      codAut: 74501234567890,
    }
    const b64 = Buffer.from(JSON.stringify(sample), "utf8").toString("base64")
    const parsed = parseAfipQr(`https://www.afip.gob.ar/fe/qr/?p=${b64}`)

    expect(parsed.cuit).toBe("30712345679")
    expect(parsed.cuitFormateado).toBe("30-71234567-9")
    expect(parsed.tipoCmpLabel).toBe("Factura A")
    expect(parsed.numeroFormateado).toBe("0005-00000428")
    expect(parsed.importe).toBe(145200.5)
    expect(parsed.cae).toBe("74501234567890")
  })

  it("parseAfipQr rechaza inputs vacíos o corruptos", () => {
    expect(() => parseAfipQr("")).toThrow()
    expect(() => parseAfipQr("https://www.afip.gob.ar/fe/qr/?p=no_valido")).toThrow()
  })
})
