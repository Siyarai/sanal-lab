# 🔬 Sanal Lab / Virtual Lab

<div align="center">

🌐 **Language / Dil:** [English](#english) | [Türkçe](#türkçe)

</div>

---

<a name="english"></a>

## 🇬🇧 English

### About

**Sanal Lab** is an interactive virtual experiment environment for physics and chemistry.  
AI teacher integration with Socratic guidance is planned.

### Current Experiments

| ID | Name | Branch | Status |
|---|---|---|---|
| `free-fall` | Free Fall | Physics — Mechanics | ✅ Ready |
| `collisions` | Collisions & Elasticity | Physics — Mechanics | ✅ Ready |
| `electric-circuit` | Electric Circuit | Physics — Electricity | ✅ Ready |

### Features

- 🎨 **Light/Dark theme** — Auto system preference + manual toggle
- 🔗 **URL routing** — Hash support for `#free-fall`, `#collisions`, `#electric-circuit`
- 📱 **Responsive** — Mobile-friendly layout, hamburger menu
- ⚡ **Error handling** — User feedback on fetch errors
- 🧹 **Memory management** — Full cleanup on experiment transitions (event listeners, RAF, etc.)
- ⏱️ **Time controls** — Play, pause, forward/rewind, speed adjustment

### Project Structure

```
sanal-lab/
├── index.html                              # Entry point
└── src/
    ├── core/
    │   ├── experiment-loader.js            # Experiment registry & loading, theme management
    │   └── main.js                         # App bootstrap, routing
    ├── styles/
    │   ├── base.css                        # CSS variables, reset, typography
    │   ├── layout.css                      # Main layout, responsive
    │   ├── components.css                  # Shared UI components
    │   ├── nav.css                         # Left navigation panel
    │   └── ai-panel.css                    # AI teacher panel
    └── experiments/
        ├── free-fall/
        │   ├── free-fall.html
        │   └── free-fall.js                # Physics engine & logic
        ├── collisions/
        │   ├── collisions.html
        │   └── collisions.js               # Matter.js physics engine
        └── electric-circuit/
            ├── electric-circuit.html
            └── electric-circuit.js         # Circuit analysis (nodal analysis)
```

### Getting Started

Serve with any HTTP server:

```bash
# Python
python3 -m http.server 8080

# Node (npx)
npx serve .
```

Then open `http://localhost:8080`.

> **Note:** Direct `file://` access won't work due to `fetch()` usage.

### Adding a New Experiment

1. Create `src/experiments/<id>/` folder
2. Write `<id>.html` and `<id>.js`
3. Call `ExperimentRegistry.register('<id>', { meta, init, destroy })` inside `<id>.js`
4. Add a `<script>` tag to `index.html`

#### Module Interface

```js
ExperimentRegistry.register('my-experiment', {
  meta: {
    name:      'Experiment Name',
    branch:    'Physics — Sub-branch',
    navBranch: 'physics',
  },
  init(container) {
    fetch('src/experiments/my-experiment/my-experiment.html')
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); })
      .then(html => { container.innerHTML = html; /* ... */ })
      .catch(err => { /* show error */ });
  },
  destroy() {
    // Cancel requestAnimationFrame, remove event listeners
  }
});
```

### AI Teacher *(Coming Soon)*

When the Anthropic API is integrated:
- Each experiment will define its own system prompt
- The AI will receive the live experiment state (parameters, measurements) as context
- Socratic mode: guides students through questions rather than giving direct answers

---

<a name="türkçe"></a>

## 🇹🇷 Türkçe

### Hakkında

**Sanal Lab**, fizik ve kimya branşları için interaktif bir sanal deney ortamıdır.  
Sokratik yöntemle rehberlik eden AI öğretmen entegrasyonu planlanmaktadır.

### Mevcut Deneyler

| ID | Ad | Branş | Durum |
|---|---|---|---|
| `free-fall` | Serbest Düşme | Fizik — Mekanik | ✅ Hazır |
| `collisions` | Çarpışmalar ve Esneklik | Fizik — Mekanik | ✅ Hazır |
| `electric-circuit` | Elektrik Devresi | Fizik — Elektrik | ✅ Hazır |

### Özellikler
- 🎨 **Açık/Koyu tema** — Otomatik sistem tercihi + manuel toggle
- 🔗 **URL routing** — `#free-fall`, `#collisions`, `#electric-circuit` hash desteği
- 📱 **Responsive** — Mobil uyumlu layout, hamburger menü
- ⚡ **Hata yönetimi** — Fetch hatalarında kullanıcıya geri bildirim
- 🧹 **Bellek yönetimi** — Deney geçişlerinde tam temizlik (event listener, RAF, vb.)
- ⏱️ **Zaman kontrolü** — Oynat, durdur, ileri/geri sar, hız ayarı

### Proje Yapısı

```
sanal-lab/
├── index.html                              # Ana giriş noktası
└── src/
    ├── core/
    │   ├── experiment-loader.js            # Deney kayıt & yükleme, tema yönetimi
    │   └── main.js                         # Uygulama başlangıcı, routing
    ├── styles/
    │   ├── base.css                        # CSS değişkenleri, reset, tipografi
    │   ├── layout.css                      # Ana sayfa düzeni, responsive
    │   ├── components.css                  # Paylaşımlı UI bileşenleri
    │   ├── nav.css                         # Sol navigasyon paneli
    │   └── ai-panel.css                    # AI öğretmen paneli
    └── experiments/
        ├── free-fall/
        │   ├── free-fall.html
        │   └── free-fall.js                # Fizik motoru & mantık
        ├── collisions/
        │   ├── collisions.html
        │   └── collisions.js               # Matter.js fizik motoru
        └── electric-circuit/
            ├── electric-circuit.html
            └── electric-circuit.js         # Devre analizi (nodal analysis)
```

### Çalıştırmak

Herhangi bir HTTP sunucusu ile açılabilir:

```bash
# Python
python3 -m http.server 8080

# Node (npx)
npx serve .
```

Ardından `http://localhost:8080` adresine git.

> **Not:** `fetch()` kullandığı için `file://` protokolüyle doğrudan açılmaz.

### Yeni Deney Eklemek

1. `src/experiments/<id>/` klasörü oluştur
2. `<id>.html` ve `<id>.js` dosyaları yaz
3. `<id>.js` içinde `ExperimentRegistry.register('<id>', { meta, init, destroy })` çağır
4. `index.html`'e `<script>` etiketi ekle

#### Modül Arayüzü

```js
ExperimentRegistry.register('my-experiment', {
  meta: {
    name:      'Deney Adı',
    branch:    'Fizik — Alt Dal',
    navBranch: 'fizik',
  },
  init(container) {
    fetch('src/experiments/my-experiment/my-experiment.html')
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); })
      .then(html => { container.innerHTML = html; /* ... */ })
      .catch(err => { /* hata göster */ });
  },
  destroy() {
    // requestAnimationFrame iptal et, event listener'ları temizle
  }
});
```

### AI Öğretmen *(Yakında)*

Anthropic API entegre edildiğinde:
- Her deney kendi sistem promptunu tanımlayacak
- AI, deneyin anlık durumunu (parametreler, ölçümler) bağlam olarak alacak
- Sokratik mod: öğrenciye direkt cevap vermek yerine sorularla yönlendirecek

---

<div align="center">
  <sub>Made with ❤️ for science education</sub>
</div>
