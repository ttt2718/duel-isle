;(() => {
  if (location.protocol === 'file:') return
  const root = document.querySelector('#root')
  const sw = navigator.serviceWorker
  const dialog = document.createElement('dialog')
  dialog.id = 'offline-panel'
  dialog.setAttribute('aria-labelledby', 'offline-title')
  dialog.innerHTML = `<section>
    <div class="row"><h2 id="offline-title">离线游玩</h2><button class="x" aria-label="关闭离线面板">×</button></div>
    <div class="isle-install">
      <img src="icon-192.png" width="48" height="48" alt="">
      <div><b>对战岛</b><p id="install-help"></p></div>
      <button id="install" hidden>安装</button>
    </div>
    <div class="isle-pack">
      <div class="row"><b id="pack-state" role="status"></b><span id="pack-percent"></span></div>
      <progress aria-label="贴图下载进度" max="1" value="0"></progress>
      <p id="pack-count"></p>
      <p id="pack-note"></p>
      <button class="primary" id="pack-action">下载全部贴图</button>
    </div>
    <div class="row"><b id="pack-shell"></b><button id="pack-update">检查更新</button></div>
    <p class="isle-tip">本地 AI、队伍和对战音效可离线使用。在线歌单需要联网，也可在设置中导入本机音乐。</p>
  </section>`
  document.body.append(dialog)
  const el = (selector) => dialog.querySelector(selector)
  const launch = document.createElement('button')
  launch.id = 'offline-open'
  launch.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2v13m-5-5 5 5 5-5M4 15v5h16v-5"/></svg><b>离线游玩</b><span></span>›'
  const mount = () => {
    const wrap = root.querySelector(':scope > .wrap')
    if (!wrap || launch.isConnected) return
    if (root.dataset.page === 'home') wrap.append(launch)
    if (root.dataset.page === 'settings')
      wrap.querySelector('h2')?.after(launch)
  }
  new MutationObserver(mount).observe(root, { childList: true })
  mount()

  let prompt,
    installed =
      navigator.standalone || matchMedia('(display-mode: standalone)').matches
  let reg,
    pack,
    running = false,
    paused = false,
    notice = '',
    failure = '',
    checking = false,
    updating = false
  let updateLabel = '检查更新',
    reload = false
  function paint() {
    const ready = pack && !pack.missing.length && !running && !failure
    const total = pack?.total || 0
    const count = total - (pack?.missing.length || 0) + (pack?.added || 0)
    const percent = total ? Math.floor((count * 100) / total) : 0
    const waiting = !!reg?.waiting
    launch.dataset.ready = !!ready
    launch.querySelector('span').textContent = waiting
      ? '有更新'
      : ready
        ? '离线就绪'
        : running
          ? '下载中 ' + percent + '%'
          : failure
            ? '需要检查'
            : count
              ? '贴图 ' + percent + '%'
              : '安装与下载'
    el('#install').hidden = !prompt || installed
    el('#install-help').textContent = installed
      ? '正在使用桌面版'
      : prompt
        ? '添加到主屏幕，独立窗口启动'
        : /iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
          ? '在 Safari 点分享 → 添加到主屏幕。请从桌面打开后再下载。'
          : '在浏览器菜单选择「安装应用」或「添加到主屏幕」。'
    el('#pack-state').textContent = failure
      ? '离线包未就绪'
      : ready
        ? '离线就绪'
        : running
          ? paused
            ? '正在暂停'
            : '正在下载贴图'
          : !pack
            ? '正在准备游戏'
            : '完整贴图包'
    el('progress').value = total ? count / total : 0
    el('#pack-percent').textContent = total ? percent + '%' : ''
    el('#pack-count').textContent = total
      ? '已保存 ' +
        count.toLocaleString() +
        ' / ' +
        total.toLocaleString() +
        ' 张 · 全包约 150 MB'
      : ''
    el('#pack-note').textContent =
      failure ||
      notice ||
      (ready
        ? '可以断网游玩了。出发前请从桌面打开，确认仍显示离线就绪。'
        : running
          ? '请保持游戏在前台。关闭此面板也会继续下载。'
          : pack
            ? '建议连接 Wi-Fi，可随时暂停。中断后只补下缺少的贴图。'
            : '首次使用请保持联网。')
    el('#pack-shell').textContent = !sw
      ? '浏览器不支持离线'
      : pack
        ? '游戏本体已缓存'
        : '等待缓存本体'
    const action = el('#pack-action')
    action.textContent = running
      ? '暂停下载'
      : !pack
        ? '重新检查'
        : ready
          ? '重新核对离线包'
          : count
            ? '继续下载'
            : '下载全部贴图'
    action.disabled =
      checking || (running && paused) || !sw || (!pack && !failure)
    el('#pack-update').textContent = waiting ? '更新并重启' : updateLabel
    el('#pack-update').disabled = !reg || running || updating || checking
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    prompt = e
    paint()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    prompt = null
    paint()
  })
  el('#install').onclick = async () => {
    const event = prompt
    prompt = null
    try {
      await event.prompt()
      await event.userChoice
    } finally {
      paint()
    }
  }
  el('.x').onclick = () => dialog.close()
  launch.onclick = () => {
    dialog.showModal()
    paint()
    if (pack && !running) inspect()
  }
  async function inspect() {
    if (checking || !sw?.controller) return
    checking = true
    paint()
    try {
      const result = await new Promise((resolve, reject) => {
        const channel = new MessageChannel()
        const timer = setTimeout(() => {
          channel.port1.close()
          reject(Error('timeout'))
        }, 30000)
        channel.port1.onmessage = ({ data }) => {
          clearTimeout(timer)
          channel.port1.close()
          data.error ? reject(Error(data.error)) : resolve(data)
        }
        sw.controller.postMessage('duel-inspect', [channel.port2])
      })
      pack = { ...result, added: 0 }
      failure = ''
      if (!pack.missing.length) notice = ''
    } catch {
      pack = null
      failure = '无法核对离线文件，请联网后重试，并检查可用空间。'
    } finally {
      checking = false
      paint()
    }
  }
  async function download() {
    if (running) {
      paused = true
      paint()
      return
    }
    if (!sw?.controller) return start()
    notice = ''
    if (!pack || !pack.missing.length) return inspect()
    running = true
    paused = false
    paint()
    let wake,
      failed = 0,
      next = 0,
      consecutive = 0
    const batch = pack
    try {
      navigator.storage?.persist?.().catch(() => {})
      wake = await navigator.wakeLock?.request('screen').catch(() => {})
      const store = await caches.open(batch.art)
      const worker = async () => {
        while (!paused && next < batch.missing.length) {
          const name = batch.missing[next++]
          const url = new URL(
            'sprites/' + name + '?v=' + batch.version,
            location.href,
          )
          let saved = false
          for (let attempt = 0; attempt < 3 && !saved; attempt++) {
            const controller = new AbortController()
            const timer = setTimeout(() => controller.abort(), 20000)
            try {
              const res = await fetch(url, {
                headers: { 'X-Duel-Download': '1' },
                signal: controller.signal,
                cache: attempt ? 'reload' : 'default',
              })
              const type = name.endsWith('.gif') ? 'image/gif' : 'image/png'
              if (
                res.status !== 200 ||
                !res.headers.get('Content-Type')?.toLowerCase().startsWith(type)
              )
                throw Error('bad response')
              const body = await res.blob()
              const sig = new Uint8Array(await body.slice(0, 8).arrayBuffer())
              const magic =
                type === 'image/gif'
                  ? [71, 73, 70, 56]
                  : [137, 80, 78, 71, 13, 10, 26, 10]
              if (body.size < 20 || magic.some((n, i) => sig[i] !== n))
                throw Error('bad image')
              await store.put(
                url.href,
                new Response(body, { headers: { 'Content-Type': type } }),
              )
              saved = true
              batch.added++
              consecutive = 0
              if (batch.added % 8 === 0) paint()
            } catch (e) {
              if (e.name === 'QuotaExceededError') {
                paused = true
                notice = '设备存储空间不足。腾出空间后可以继续下载。'
              }
              if (paused || !navigator.onLine || attempt === 2) break
              await new Promise((resolve) =>
                setTimeout(resolve, 500 * (attempt + 1)),
              )
            } finally {
              clearTimeout(timer)
            }
          }
          if (!saved) {
            failed++
            if (++consecutive >= 12 || !navigator.onLine) paused = true
          }
        }
      }
      await Promise.all(Array.from({ length: 6 }, worker))
      if (!notice)
        notice = failed
          ? '部分贴图未下载，请检查网络后继续。'
          : paused
            ? '已暂停，进度已保留。'
            : ''
    } catch {
      notice = '写入失败，请检查可用空间后继续。'
    } finally {
      wake?.release().catch(() => {})
      await inspect()
      running = false
      paint()
    }
  }
  el('#pack-action').onclick = download
  el('#pack-update').onclick = async () => {
    if (reg.waiting) {
      reload = true
      reg.waiting.postMessage('duel-activate')
      return
    }
    updating = true
    updateLabel = '正在检查'
    paint()
    try {
      await reg.update()
      updateLabel = reg.installing ? '正在更新' : '已是最新'
    } catch {
      updateLabel = '联网重试'
    } finally {
      updating = false
      paint()
    }
  }
  function watchUpdate() {
    const worker = reg.installing
    if (!worker) return
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant') updateLabel = '更新失败，重试'
      if (worker.state === 'installed') setTimeout(paint, 100)
      paint()
    })
  }
  async function start() {
    if (!sw) {
      failure = '请用支持离线存储的浏览器打开游戏。'
      paint()
      return
    }
    try {
      reg = await sw.register('sw.js')
      reg.onupdatefound = watchUpdate
      watchUpdate()
      if (sw.controller) await inspect()
      else
        setTimeout(() => {
          if (!sw.controller) {
            failure = '本体缓存尚未完成，请检查网络后重试。'
            paint()
          }
        }, 30000)
    } catch {
      failure = '无法启用离线存储，请检查浏览器设置后重试。'
    }
    paint()
  }
  sw?.addEventListener('controllerchange', () => {
    if (reload) location.reload()
    else if (!running) inspect()
  })
  window.addEventListener('offline', () => {
    if (running) {
      paused = true
      notice = '网络已断开，进度已保留。'
      paint()
    }
  })
  paint()
  start()
})()
