#!/bin/bash
# Copia la URL y la clave de la API de ActiveCampaign (el CRM) guardadas (cifradas) en 4Geeks
# Center al .env de esta app, sin mostrarlas nunca. Se ejecuta en el servidor. Úsalo también si
# rotáis la clave. Ringover solo LEE del CRM (deals del pipeline de España y sus contactos).
set -euo pipefail
ENV=/opt/ringover/.env
read_setting() {
  docker exec -i controltower-backend-1 python3 - "$1" <<'PY'
import asyncio, sys
from app.core.database import AsyncSessionLocal
from app.api.settings import get_decrypted_setting
async def m():
    async with AsyncSessionLocal() as db:
        v = await get_decrypted_setting(sys.argv[1], db)
        print(v or "", end="")
asyncio.run(m())
PY
}
URL=$(read_setting ac_api_url)
KEY=$(read_setting ac_api_key)
[ -n "$URL" ] && [ -n "$KEY" ] || { echo "4Geeks Center no tiene las credenciales de ActiveCampaign"; exit 1; }
umask 077
touch "$ENV"
grep -v -e '^AC_API_URL=' -e '^AC_API_KEY=' "$ENV" > "$ENV.tmp" || true
printf 'AC_API_URL=%s\nAC_API_KEY=%s\n' "${URL%/}" "$KEY" >> "$ENV.tmp"
mv "$ENV.tmp" "$ENV"
chmod 600 "$ENV"
echo "Credenciales de ActiveCampaign importadas en $ENV (URL de ${#URL} caracteres, clave de ${#KEY})"
