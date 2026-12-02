import { api } from '../api.js';
import { store } from '../store.js';
import { CATEGORY_ICON, CATEGORY_LABEL, CONDITION_LABEL, coverHtml, debounce, esc, toast } from '../ui.js';

const MAX_IMAGES = 3;

/** 浏览器端压缩：把照片压到 900px、JPEG 0.82，避免把几 MB 原图塞进接口 */
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 900 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('图片解析失败'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}

export default async function renderPublish({ query }) {
  const view = document.getElementById('view');
  if (!store.isLoggedIn()) {
    location.hash = '#/login?next=/publish';
    return undefined;
  }

  const editingId = query.edit ? Number(query.edit) : null;
  let images = [];
  let tags = [];
  let autoCategory = '';
  let categoryTouched = false;

  const presetCategory = query.category || '';
  view.innerHTML = `
  <div class="container section" style="max-width:820px">
    <div class="section-head">
      <div>
        <h2>${editingId ? '编辑闲置' : '发布闲置'}</h2>
        <p class="muted">描述越具体，智能匹配越准。填上"想换什么"，系统会主动帮你找邻居。</p>
      </div>
    </div>

    <form class="card pad" id="publish-form" novalidate>
      <div class="field">
        <label for="f-title">标题 <span class="muted">（2-40 字）</span></label>
        <input class="input" id="f-title" name="title" maxlength="40" placeholder="例如：小米护眼台灯 Pro 九成新" required />
      </div>

      <div class="form-grid">
        <div class="field">
          <label for="f-category">类别</label>
          <select class="select" id="f-category" name="category">
            ${Object.entries(CATEGORY_LABEL).map(([key, label]) => `<option value="${key}" ${presetCategory === key ? 'selected' : ''}>${CATEGORY_ICON[key]} ${label}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="f-condition">成色</label>
          <select class="select" id="f-condition" name="conditionLevel">
            ${Object.entries(CONDITION_LABEL).map(([key, label]) => `<option value="${key}" ${key === 'good' ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="field">
        <label for="f-desc">详细描述</label>
        <textarea class="textarea" id="f-desc" name="description" maxlength="1000"
          placeholder="说明使用时长、成色细节、附赠配件、为什么想换……"></textarea>
      </div>

      <div class="field">
        <label for="f-expected">期望交换什么 <span class="muted">（智能匹配的关键）</span></label>
        <input class="input" id="f-expected" name="expectedExchange" maxlength="200"
          placeholder="例如：想换一台护眼台灯或者桌面小家电" />
        <span class="hint">写清楚想要的品类和用途，匹配准确率更高</span>
      </div>

      <div class="form-grid">
        <div class="field">
          <label for="f-value">参考估值（元）</label>
          <input class="input" id="f-value" name="estValue" type="number" min="0" max="100000" value="0" />
        </div>
        <div class="field">
          <label for="f-mode">交换方式</label>
          <select class="select" id="f-mode" name="tradeMode">
            <option value="swap">物物交换</option>
            <option value="give">免费赠送</option>
          </select>
        </div>
      </div>

      <div class="field">
        <label>标签 <span class="muted">（留空将由 AI 自动生成）</span></label>
        <div class="tag-editor" id="tag-editor">
          <input class="input" id="tag-input" placeholder="输入后回车添加标签" style="max-width:220px" />
        </div>
        <div class="row wrap" id="ai-tags" style="margin-top:8px"></div>
        <span class="hint" id="ai-hint">AI 会根据标题与描述推荐标签</span>
      </div>

      <div class="field">
        <label>物品图片 <span class="muted">（最多 ${MAX_IMAGES} 张，自动压缩）</span></label>
        <div class="row wrap" id="image-list"></div>
        <input type="file" id="image-input" accept="image/*" multiple hidden />
        <button type="button" class="btn sm" id="pick-image" style="margin-top:8px">＋ 选择图片</button>
      </div>

      <div class="divider"></div>
      <div class="row" style="justify-content:flex-end">
        <button type="button" class="btn" id="cancel-btn">取消</button>
        <button type="submit" class="btn primary" id="submit-btn">${editingId ? '保存修改' : '发布闲置'}</button>
      </div>
    </form>
  </div>`;

  const $ = (sel) => view.querySelector(sel);
  const titleInput = $('#f-title');
  const descInput = $('#f-desc');

  if (editingId) {
    try {
      const { data } = await api.item(editingId);
      const it = data.item;
      titleInput.value = it.title;
      $('#f-category').value = it.category;
      $('#f-condition').value = it.conditionLevel;
      descInput.value = it.description;
      $('#f-expected').value = it.expectedExchange;
      $('#f-value').value = it.estValue;
      $('#f-mode').value = it.tradeMode;
      tags = [...it.tags];
      images = [...it.images];
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  function renderTags() {
    const editor = $('#tag-editor');
    editor.querySelectorAll('.tag-chip').forEach((n) => n.remove());
    for (const tag of tags) {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.innerHTML = `${esc(tag)}<button type="button" aria-label="删除">×</button>`;
      chip.querySelector('button').addEventListener('click', () => {
        tags = tags.filter((t) => t !== tag);
        renderTags();
      });
      editor.insertBefore(chip, $('#tag-input'));
    }
  }

  function renderImages() {
    const list = $('#image-list');
    list.innerHTML = images.map((src, index) => `
      <div style="position:relative;width:96px;height:96px;border-radius:12px;overflow:hidden;border:1px solid var(--line)">
        <img src="${esc(src)}" alt="" style="width:100%;height:100%;object-fit:cover" />
        <button type="button" data-remove="${index}" style="position:absolute;top:2px;right:2px;border:0;border-radius:50%;width:20px;height:20px;background:rgba(0,0,0,.55);color:#fff;line-height:1">×</button>
      </div>`).join('');
    list.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        images.splice(Number(btn.dataset.remove), 1);
        renderImages();
      });
    });
  }

  $('#tag-input').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const value = e.target.value.trim();
    if (!value) return;
    if (tags.length >= 8) return toast('最多 8 个标签', 'err');
    if (!tags.includes(value)) tags.push(value);
    e.target.value = '';
    renderTags();
  });

  $('#pick-image').addEventListener('click', () => $('#image-input').click());
  $('#image-input').addEventListener('change', async (e) => {
    const files = [...e.target.files].slice(0, MAX_IMAGES - images.length);
    for (const file of files) {
      try {
        images.push(await compressImage(file));
      } catch (err) { toast(err.message, 'err'); }
    }
    e.target.value = '';
    renderImages();
  });

  /** 输入标题后自动请求标签与类别建议 */
  const suggest = debounce(async () => {
    const title = titleInput.value.trim();
    if (title.length < 2) return;
    try {
      const { data } = await api.suggestTags({
        title,
        description: descInput.value.trim(),
        category: $('#f-category').value,
      });
      autoCategory = data.category;
      const host = $('#ai-tags');
      host.innerHTML = data.tags.filter((t) => !tags.includes(t)).length
        ? `<span class="muted small">AI 推荐：</span>${data.tags.filter((t) => !tags.includes(t)).map((t) => `<button type="button" class="chip" data-add="${esc(t)}">＋ ${esc(t)}</button>`).join('')}`
        : '';
      host.querySelectorAll('[data-add]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (tags.length < 8 && !tags.includes(btn.dataset.add)) tags.push(btn.dataset.add);
          renderTags();
          btn.remove();
        });
      });
      $('#ai-hint').textContent = `AI 判断类别：${CATEGORY_LABEL[autoCategory] || '其他'}`;
      // 用户还没手动改过类别时，按 AI 推断自动选中
      if (!categoryTouched && autoCategory) $('#f-category').value = autoCategory;
    } catch { /* 静默失败，不影响手动填写 */ }
  }, 450);

  document.getElementById('f-category').addEventListener('change', () => { categoryTouched = true; });
  titleInput.addEventListener('input', suggest);
  descInput.addEventListener('input', suggest);
  $('#cancel-btn').addEventListener('click', () => history.back());

  $('#publish-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#submit-btn');
    const payload = {
      title: titleInput.value.trim(),
      description: descInput.value.trim(),
      category: $('#f-category').value,
      conditionLevel: $('#f-condition').value,
      tradeMode: $('#f-mode').value,
      expectedExchange: $('#f-expected').value.trim(),
      estValue: Number($('#f-value').value) || 0,
      tags: [...tags],
      images: [...images],
    };
    if (payload.title.length < 2) return toast('标题至少 2 个字', 'err');
    if (payload.tradeMode === 'swap' && !payload.expectedExchange) {
      return toast('建议填写期望交换的物品，匹配会更准', 'err');
    }
    btn.disabled = true;
    try {
      const res = editingId
        ? await api.updateItem(editingId, payload)
        : await api.createItem(payload);
      const item = res.data.item;
      if (item.status === 'pending_review') {
        toast('内容需要人工审核，通过后自动上架', 'ok');
        location.hash = '#/me';
        return;
      }
      toast(editingId ? '已保存修改' : '发布成功，去看看谁想和你交换', 'ok');
      location.hash = `#/match/${item.id}`;
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
    }
  });

  renderTags();
  renderImages();
  void coverHtml;
  return undefined;
}

