async def test_external_place_can_issue_and_verify_ticket_without_mp(client):
    # Nao-exclusividade: place sem OAuth MP cria order external, confirma e emite ticket TLP1
    o = (
        await client.post(
            "/orders",
            json={
                "place_id": "ferv_external_only",
                "module": "ticket",
                "method": "external",
                "product": "entrada_fervedouro",
                "amount_cents": 2000,
            },
        )
    ).json()

    # Antes de confirmar -> 409
    r_unpaid = await client.post(
        "/tickets/issue",
        json={"place_id": "ferv_external_only", "order_ref": o["order_ref"]},
    )
    assert r_unpaid.status_code == 409

    # Confirmar pagamento externo -> emite ticket (auto-provisiona chaves Ed25519)
    await client.post(f"/orders/{o['order_ref']}/confirm-external", json={})
    r_t = await client.post(
        "/tickets/issue",
        json={
            "place_id": "ferv_external_only",
            "order_ref": o["order_ref"],
            "product": "entrada_fervedouro",
        },
    )
    assert r_t.status_code == 201
    t = r_t.json()
    assert t["payload"].startswith("JLPAY1:ferv_external_only:")
    assert "|" in t["qr_text"]
    assert "COMPROVANTE COMERCIAL" in t["disclaimer"]

    # Idempotencia por order_ref
    r_t2 = await client.post(
        "/tickets/issue",
        json={"place_id": "ferv_external_only", "order_ref": o["order_ref"]},
    )
    assert r_t2.json()["ticket_id"] == t["ticket_id"]

    # Pubkey disponivel p/ sync PocketBase places.ticket_pubkey
    pk = await client.get("/tickets/places/ferv_external_only/pubkey")
    assert pk.status_code == 200
    assert pk.json()["ticket_pub"] == t["pubkey"]

    # Verify via qr_text + mark_used
    v1 = (
        await client.post(
            "/tickets/verify",
            json={"qr_text": t["qr_text"], "device_id": "tab_01", "mark_used": True},
        )
    ).json()
    assert v1["valid"] is True
    assert v1["product"] == "entrada_fervedouro"

    # Segundo uso rejeitado
    v2 = (
        await client.post(
            "/tickets/verify",
            json={"qr_text": t["qr_text"], "device_id": "tab_02", "mark_used": True},
        )
    ).json()
    assert v2 == {"valid": False, "reason": "already_used"}

    # Anti-conflito normativo: QR de voucher oficial ou TTS rejeitado silenciosamente
    for foreign in ["VOUCHER:mateiros:999", "TTS:2027:abc|sig", "https://sectur.to.gov.br/v/1"]:
        vf = (await client.post("/tickets/verify", json={"qr_text": foreign})).json()
        assert vf == {"valid": False, "reason": "not_jlpay1"}
