# Terminal Bulmaca Haritası

Bu, `/terminal/` sayfasındaki bulmacanın tam gezinme şeması — kritik yol (yeşil), çıkmaz sokaklar/oyalayıcılar (gri, kesikli) ve engellenen denemeler (kırmızı) ayrı renklerde.

```mermaid
flowchart TD
    START(["Sayfa açılır<br/>guest@career-portal:~$<br/>cwd: /"])

    START --> LS["ls<br/>→ README.txt, projects/"]
    START --> LSA["ls -a<br/>→ + .secrets/ (gizli klasör ortaya çıkar)"]
    START --> ALWAYS["help · pwd · whoami · clear<br/>(her zaman kullanılabilir, bilgi amaçlı)"]
    START --> BLOCKED["sudo · rm -rf /<br/>→ esprili ret"]

    LS -.-> CATREADME
    LSA --> CATREADME["cat README.txt<br/>→ 'help ile başla' karşılama mesajı"]

    LSA --> CDPROJECTS["cd projects"]
    CDPROJECTS --> CATNOTES["cat notes.txt<br/>→ github.com/kayraulgen linki"]
    CATNOTES -.-> DEADEND1(["Çıkmaz sokak<br/>(bulmacaya katkısı yok)"])

    LSA --> CDSECRETS["cd .secrets<br/>(sadece ls -a sonrası keşfedilebilir)"]
    CDSECRETS --> CATHINT["cat hint.txt<br/>→ 'psql dene' ipucu"]

    CATHINT --> PSQL["psql<br/>→ moda geçiş: kayra_db=#"]

    subgraph PSQLMODE["psql modu"]
        PSQL --> DT["\\dt<br/>→ tablolar: red_herrings, candidates"]
        DT --> SELHERRING["SELECT * FROM red_herrings<br/>→ spam kayıtlar"]
        SELHERRING -.-> DEADEND2(["Çıkmaz sokak<br/>(gerçek anahtar burada değil)"])
        DT --> SELCAND["SELECT * FROM candidates<br/>→ unlock_key: KAYRA-UNLOCK-2026"]
        PSQL --> BADSQL["geçersiz SQL<br/>→ syntax error + ipucu"]
        BADSQL -.-> DT
    end

    SELCAND --> QUIT["\\q / exit / quit<br/>→ shell moduna dönüş"]

    QUIT --> DOCKERPS["docker ps<br/>→ 'çalışan container yok'"]
    DOCKERPS --> DOCKERPSA["docker ps -a<br/>→ cv-vault: Exited"]
    DOCKERPSA --> DOCKERSTART["docker start cv-vault<br/>→ Up (healthy)"]

    DOCKERSTART --> EXECNOKEY["docker exec cv-vault unlock<br/>(anahtarsız)<br/>→ hata"]
    EXECNOKEY -.-> DOCKERSTART

    DOCKERSTART --> EXECWRONG["docker exec cv-vault unlock --key YANLIŞ<br/>→ 'geçersiz anahtar'"]
    EXECWRONG -.-> DOCKERSTART

    DOCKERSTART --> EXECRIGHT["docker exec cv-vault unlock --key KAYRA-UNLOCK-2026"]
    EXECRIGHT --> WIN(["🎉 CV kilidini açar<br/>indirme linki belirir"])

    QUIT -.-> EXECBEFORESTART["docker exec ... (start'tan önce)<br/>→ 'container çalışmıyor' hatası"]
    EXECBEFORESTART -.-> DOCKERPSA

    classDef critical fill:#0a2e0a,stroke:#7ee787,stroke-width:2px,color:#baffc9;
    classDef dead fill:#1a1a1a,stroke:#666,stroke-width:1px,stroke-dasharray:4 3,color:#999;
    classDef blocked fill:#2e0a0a,stroke:#ff6b6b,stroke-width:1px,color:#ffb4b4;
    classDef info fill:#161616,stroke:#5f8f6a,stroke-width:1px,color:#baffc9;
    classDef win fill:#0a2e0a,stroke:#ffb454,stroke-width:3px,color:#ffe8b4;

    class START,LSA,CATREADME,CDSECRETS,CATHINT,PSQL,DT,SELCAND,QUIT,DOCKERPS,DOCKERPSA,DOCKERSTART,EXECRIGHT critical;
    class LS,CDPROJECTS,CATNOTES,DEADEND1,SELHERRING,DEADEND2,BADSQL,EXECNOKEY,EXECWRONG,EXECBEFORESTART dead;
    class BLOCKED blocked;
    class ALWAYS info;
    class WIN win;
```

## Kritik yol (en kısa çözüm)

```
ls -a → cd .secrets → cat hint.txt → psql → \dt → SELECT * FROM candidates
→ \q → docker ps -a → docker start cv-vault
→ docker exec cv-vault unlock --key KAYRA-UNLOCK-2026
```

**11 komut**, üç farklı teknik alan (shell/dosya sistemi, SQL, Docker) dokunuyor.

## Oyalayıcılar / çıkmaz sokaklar

| Yol | Ne oluyor |
|---|---|
| `cd projects` → `cat notes.txt` | Gerçek GitHub profiline link veriyor, bulmacaya katkısı yok |
| `SELECT * FROM red_herrings` | Sahte/spam kayıtlar döner, doğru tablo değil |
| `docker exec` (start'tan önce) | "container çalışmıyor" hatası, `docker start` gerektiğini hatırlatır |
| Yanlış anahtarla `unlock` | Hata verir ama container'ı durdurmaz — sınırsız deneme hakkı var |
| `sudo`, `rm -rf /` | Anında esprili ret, hiçbir state değişmez |

## Güvenlik ağı

`help` komutu her an, her modda çalışır ve mevcut komutları listeler — bulmaca "bilinmesi gereken sihirli kelime" değil, "temel CLI/SQL/Docker kelime dağarcığı" test ediyor. Tamamen kaybolmak mümkün değil, sadece zaman alabilir.
