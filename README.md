# TRP — Controle do veículo

Manutenção, combustível e gastos do(s) seu(s) veículo(s). Sem login, sem internet, sem Base44.
Funciona de dois jeitos: **no PC (Linux)** e **como app Android**.

---
## A) No PC
Requisitos: Node.js 20.19+ (ou 22+).
```bash
./iniciar.sh          # abre http://localhost:4173   (Windows: iniciar.bat)
```
Dados em `data/db.json` e fotos em `data/uploads/` (copie a pasta `data/` para fazer backup).
Outra porta: `PORT=4200 ./iniciar.sh`. Outra pasta de dados: `DATA_DIR=/caminho ./iniciar.sh`.
`npm run dev` sobe com recarga automática.

---
## B) App Android (APK)
No celular os dados ficam **dentro do próprio aparelho** (IndexedDB); não precisa do PC.

### Opção 1 — GitHub gera o APK para você (não precisa instalar nada)
1. Crie um repositório no GitHub e envie esta pasta
   (`git init && git add . && git commit -m app`, depois `git remote add origin ... && git push -u origin main`).
2. No repositório: aba **Actions → "Gerar APK Android" → Run workflow**.
3. Quando terminar (~5 min), abra a execução e baixe o artefato **trp-veiculo-apk** (zip com `app-debug.apk`).

### Opção 2 — Compilar no seu Linux
Requisitos: Node 20.19+, **JDK 21** e o **Android SDK** (o jeito mais fácil é instalar o Android Studio
e abri-lo uma vez para ele baixar o SDK).
```bash
export ANDROID_HOME=$HOME/Android/Sdk      # onde o SDK foi instalado
npm install
npm run android:apk
# resultado: android/app/build/outputs/apk/debug/app-debug.apk
```

### Instalar no celular
1. Passe o `app-debug.apk` para o celular (cabo USB, Drive, Telegram…).
2. Abra o arquivo e permita "Instalar apps desconhecidos" para o app que você usou.
3. Ou, com depuração USB ativada: `adb install -r app-debug.apk`.

Depois de mudar algo no código, rode `npm run android:apk` de novo.

---
## Backup e migração entre aparelhos
Configurações (engrenagem) → **Exportar** gera um `.json` (no celular inclui as fotos); **Importar** restaura.
Dá para levar os dados do PC para o celular: exporte no PC e importe no app Android
(do PC vão só os registros, sem as fotos).

## Logo
Salve a imagem em `public/logo.png` e recompile. Sem ela aparece o texto "TRP".
O ícone do app Android fica em `android/app/src/main/res/mipmap-*`.
