# Terminal Bulmaca Haritası

Bu, `/terminal/` sayfasındaki bulmacanın tam gezinme şeması — kritik yol (yeşil), çıkmaz sokaklar/oyalayıcılar (gri, kesikli) ve engellenen denemeler (kırmızı) ayrı renklerde.

**Tasarım ilkesi (v2):** Her adım gerçek, standart komut syntax'ı kullanıyor — uydurma alt komut/flag yok (`unlock --key` gibi bir mini-DSL kaldırıldı). Teknik gereklilik, komutları ezberlemekten değil, `.pgpass` formatını tanımak ya da `docker exec <container> <komut>`'un ne yaptığını gerçekten bilmek gibi **gerçek araç bilgisinden** geliyor.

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
    CDSECRETS --> LSA2["ls -a<br/>(.pgpass da '.' ile başladığı için gizli)"]
    LSA2 --> CATPGPASS["cat .pgpass<br/>→ gerçek pgpass formatı:<br/>host:port:db:user:pass"]

    CATPGPASS --> PSQL["psql<br/>(dosya 'psql dene' demiyor —<br/>formatı tanımak senin işin)"]

    subgraph PSQLMODE["psql modu"]
        PSQL --> DT["\\dt<br/>→ tablolar: red_herrings, candidates"]
        DT --> SELHERRING["SELECT * FROM red_herrings<br/>→ spam kayıtlar"]
        SELHERRING -.-> DEADEND2(["Çıkmaz sokak<br/>(dosya adı burada değil)"])
        DT --> SELCAND["SELECT * FROM candidates<br/>→ vault_file: cv_gercekten_son_v2.pdf"]
        PSQL --> BADSQL["geçersiz SQL<br/>→ syntax error"]
        BADSQL -.-> DT
    end

    SELCAND --> QUIT["\\q / exit / quit<br/>→ shell moduna dönüş"]

    QUIT --> DOCKERPS["docker ps<br/>→ 'çalışan container yok'"]
    DOCKERPS --> DOCKERPSA["docker ps -a<br/>→ cv-vault: Exited"]
    DOCKERPSA --> DOCKERSTART["docker start cv-vault<br/>→ Up (healthy)"]

    DOCKERSTART --> EXECLS["docker exec cv-vault ls<br/>→ genel bir root dizini<br/>(dosya adını ifşa etmez)"]
    EXECLS -.-> DEADEND3(["Meraklı ama sonuçsuz —<br/>dosya adı sadece SQL'den gelir"])

    DOCKERSTART --> EXECWRONG["docker exec cv-vault cat yanlis.pdf<br/>→ 'No such file or directory'"]
    EXECWRONG -.-> DOCKERSTART

    DOCKERSTART --> EXECRIGHT["docker exec cv-vault cat cv_gercekten_son_v2.pdf<br/>(standart docker exec + cat syntax'ı)"]
    EXECRIGHT --> WIN(["🎉 CV kilidini açar<br/>indirme linki belirir"])

    QUIT -.-> EXECBEFORESTART["docker exec ... (start'tan önce)<br/>→ 'container çalışmıyor' hatası"]
    EXECBEFORESTART -.-> DOCKERPSA

    classDef critical fill:#0a2e0a,stroke:#7ee787,stroke-width:2px,color:#baffc9;
    classDef dead fill:#1a1a1a,stroke:#666,stroke-width:1px,stroke-dasharray:4 3,color:#999;
    classDef blocked fill:#2e0a0a,stroke:#ff6b6b,stroke-width:1px,color:#ffb4b4;
    classDef info fill:#161616,stroke:#5f8f6a,stroke-width:1px,color:#baffc9;
    classDef win fill:#0a2e0a,stroke:#ffb454,stroke-width:3px,color:#ffe8b4;

    class START,LSA,CATREADME,CDSECRETS,LSA2,CATPGPASS,PSQL,DT,SELCAND,QUIT,DOCKERPS,DOCKERPSA,DOCKERSTART,EXECRIGHT critical;
    class LS,CDPROJECTS,CATNOTES,DEADEND1,SELHERRING,DEADEND2,BADSQL,EXECLS,DEADEND3,EXECWRONG,EXECBEFORESTART dead;
    class BLOCKED blocked;
    class ALWAYS info;
    class WIN win;
```

## Kritik yol (en kısa çözüm)

```
ls -a → cd .secrets → ls -a → cat .pgpass → psql → \dt → SELECT * FROM candidates
→ \q → docker ps -a → docker start cv-vault
→ docker exec cv-vault cat cv_gercekten_son_v2.pdf
```

**11 komut, hepsi gerçek/standart syntax** — uydurma bir alt komut ya da flag yok. `-it`, başındaki `/` gibi varyasyonlar (`docker exec -it cv-vault cat /cv_gercekten_son_v2.pdf`) da kabul ediliyor, gerçek docker'daki gibi.

## v1 → v2 değişikliği

| | v1 | v2 |
|---|---|---|
| İpucu dosyası | `hint.txt`, düz metinle "psql dene" diyordu | `.pgpass`, gerçek Postgres credential formatı — tanımak sana kalmış |
| Kilit açma | `docker exec cv-vault unlock --key <KEY>` (uydurma alt komut) | `docker exec cv-vault cat <dosya>` (standart, gerçek syntax) |
| Test edilen bilgi | "hint'i oku, komutu kopyala" | "`.pgpass` formatını tanı, `exec`'in içeride komut çalıştırdığını bil" |

## Oyalayıcılar / çıkmaz sokaklar

| Yol | Ne oluyor |
|---|---|
| `cd projects` → `cat notes.txt` | Gerçek GitHub profiline link veriyor, bulmacaya katkısı yok |
| `SELECT * FROM red_herrings` | Sahte/spam kayıtlar döner, doğru tablo değil |
| `docker exec cv-vault ls` | Gerçekçi ama jenerik bir root dizini gösterir, dosya adını ifşa etmez — SQL adımı hâlâ gerekli |
| Yanlış dosya adıyla `cat` | "No such file or directory", container'ı durdurmaz — sınırsız deneme hakkı var |
| `docker exec` (start'tan önce) | "container çalışmıyor" hatası, `docker start` gerektiğini hatırlatır |
| `sudo`, `rm -rf /` | Anında esprili ret, hiçbir state değişmez |

## Güvenlik ağı

`help` komutu her an, her modda çalışır ve mevcut komutları listeler (`psql`, `docker` dahil) — bulmaca "bilinmesi gereken sihirli kelime" değil, "temel CLI/SQL/Docker kelime dağarcığı ve konvansiyonları" test ediyor. Tamamen kaybolmak mümkün değil, sadece zaman alabilir.
