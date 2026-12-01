// 界面中英文切换。
// 做法：界面代码里的文字仍然写中文；英文界面时，面板自动把「完全匹配」字典或规则的文字节点和
// placeholder / title 换成英文。用户输入的内容和模型生成的内容不会完全匹配，所以不会被误改。

let LANG = "zh";
export function setLang(l) { LANG = l === "en" ? "en" : "zh"; }
export function getLang() { return LANG; }
export function defaultLang() {
  try { return (navigator.language || "en").toLowerCase().startsWith("zh") ? "zh" : "en"; } catch { return "en"; }
}

const EN = {
  // ---- 导航 / 通用 ----
  "创作": "Create", "视频": "Video", "灵感": "Inspire", "素材": "Library", "记录": "History", "设置": "Settings",
  "反推 · 生图 · 生视频": "Reverse · Image · Video",
  "复制": "Copy", "删除": "Delete", "编辑": "Edit", "保存": "Save", "添加": "Add", "移除": "Remove", "清空": "Clear",
  "重命名": "Rename", "显示": "Show", "隐藏": "Hide", "读取": "Load", "搜索": "Search", "加载更多": "Load more",
  "已复制": "Copied", "复制失败": "Copy failed", "新名字": "New name", "去设置": "Go to Settings",
  "还没有填写任何 API Key，": "No API key yet — ", "本地上传": "Upload", "参考": "Ref", "结果": "Result",
  "产品": "Product", "自动": "Auto", "默认": "Default", "全部": "All", "其他": "Other", "未分类": "Unsorted",
  "条": "", "组": "sets", "低": "Low", "中": "Med", "高": "High", "很高": "Very high", "最高": "Max",
  "官方": "official", "英文": "English", "中文": "Chinese",

  // ---- 参考图 ----
  "参考图": "Reference image",
  "在任意网页把鼠标停在图片上，点": "Hover over any image on the web and click",
  "「反推」": "“Reverse”",
  "也可以右键图片，或把图片拖到这里 / 直接 Ctrl+V 粘贴": "Or right-click an image, drag one here, or paste with Ctrl+V",
  "读取图片中…": "Loading image…", "来源：": "Source: ", "☆ 收藏这组色卡": "☆ Save palette",

  // ---- 反推 ----
  "反推提示词": "Reverse prompt", "反推模型": "Reverse model", "精度": "Detail", "高精度": "Detailed", "标准": "Standard",
  "反推": "Reverse", "重新反推": "Reverse again", "识别为：": "Detected: ",
  "英文提示词": "English prompt", "中文提示词": "Chinese prompt",
  "☆ 收藏提示词": "☆ Save prompt", "＋ 加入批量清单": "+ Add to batch", "＋ 加入批量": "+ Batch", "＋词": "+Kw",
  "提示词变体": "Prompt variations", "从这条提示词派生出新方向": "Branch new directions from this prompt",
  "每个方向": "Per direction", "生成变体": "Generate", "全部加入批量清单": "Add all to batch",
  "补充要求（可选），如：主体换成保温杯 / 用于小红书封面": "Extra instructions (optional), e.g. swap the subject for a tumbler / for an Instagram cover",
  "同风格换主体": "Same style, new subject", "同构图换场景": "Same layout, new scene", "同光线换故事": "Same light, new story",
  "同配色换用途": "Same palette, new use", "同体系系列图": "Series", "电商详情套图": "E-commerce set",
  "保留媒介、画风、光线、色彩和质感，换成不同的主体": "Keep medium, style, light, color and texture; change the subject",
  "保留构图、景别、机位和主体摆放，换到不同的场景和环境": "Keep composition, framing, camera and placement; change the setting",
  "保留光线和色调氛围，讲一个不同的画面故事": "Keep the light and mood; tell a different story",
  "保留整套配色，改成不同的商业用途，比如海报、包装、Banner、社媒封面": "Keep the palette; adapt to another commercial use such as posters, packaging, banners or social covers",
  "同一套视觉体系下的一组系列画面，彼此有变化，但一眼能看出是同一系列": "A set of images in one visual system — varied, but clearly a series",
  "同一视觉风格下的电商详情页套图：主图、使用场景、细节特写、卖点展示、规格或包装": "A product-page set in one style: hero, lifestyle, detail close-up, selling point, specs or packaging",
  "放进编辑框": "To editor", "至少选一个方向": "Pick at least one direction", "先反推一张图": "Reverse an image first",
  "主体": "Subject", "构图": "Composition", "镜头": "Camera", "光线": "Lighting", "色彩": "Color", "质感": "Texture", "背景": "Background", "风格": "Style", "动态": "Motion",

  // ---- 生成 ----
  "生成": "Generate", "复刻这张图": "Remake this image", "套用到我的产品": "Apply to my product",
  "把参考图一起发给模型（更像原图）": "Send the reference image too (closer to the original)",
  "管理产品": "Manage products", "附带参考图作为风格参考": "Also send the reference image as a style reference",
  "参考色卡": "Use palette", "沿用色彩秩序和光色氛围，不改主体和构图": "Carry over the color order and light mood; subject and layout unchanged",
  "姿势参考": "Pose reference", "只约束动作、位置和受力，不学长相和画风": "Constrains pose, position and balance only — not identity or style",
  "还没有姿势图：": "No pose image yet: ", "用当前参考图": "Use current reference", "换一张": "Replace",
  "重新解析": "Re-analyze", "也可以在网页图片上右键「设为姿势参考图」": "You can also right-click an image → “Set as pose reference”",
  "发送姿势图给生图模型": "Send the pose image to the model as",
  "转成线稿再发（推荐，不容易串风格）": "Line art (recommended, avoids style bleed)",
  "发原图（姿势更准，可能带入原图风格）": "Original photo (more accurate, may leak style)",
  "不发图，只用文字描述": "Don't send — text description only",
  "最终提示词（可直接修改）": "Final prompt (editable)", "按反推结果重新填写": "Refill from reverse result",
  "提示词已手动修改 · 点此按反推结果重新填写": "Edited manually · click to refill from reverse result",
  "反推完成后会自动填写，也可以直接输入": "Filled in after reversing, or type your own",
  "模型": "Model", "比例": "Ratio", "清晰度": "Resolution", "质量": "Quality", "数量": "Count",
  "只用提示词生成（不发送参考图）": "Prompt only (no reference images sent)",
  "（这个模型需要先把参考图上传到 APIMart，保留 3 天）": " (this model needs references uploaded to APIMart first, kept 3 days)",
  "这个模型只支持文字生图，参考图不会生效，请换模型或取消参考图": "This model is text-to-image only; switch models or turn off reference images",
  "＋ 色卡：还没有可用的色卡": "+ Palette: none available yet", "＋ 姿势参考：还没有姿势图": "+ Pose: no pose image yet",
  "＋ 姿势参考：等待解析完成": "+ Pose: waiting for analysis",
  "提交中…": "Submitting…", "已提交，生成完成后自动保存": "Submitted — results save automatically when done",
  "当前参考图的色卡": "Palette from current reference", "还没有色卡（先反推或收藏一组）": "No palettes yet (reverse or save one first)",
  "正在读取…": "Loading…", "正在解析动作…": "Analyzing pose…",

  // ---- 批量 ----
  "批量清单": "Batch list",
  "每条提示词都按上面「生成」区域的设置出图（模型、比例、清晰度、质量、数量、参考图、色卡、姿势）。在「套用到我的产品」模式下，变体和抽卡写出的场景提示词会自动套到你的产品上。": "Each prompt uses the settings in Generate above (model, ratio, resolution, quality, count, references, palette, pose). In “Apply to my product” mode, scene prompts from variations and the deck are applied to your product automatically.",
  "还没有内容。可以从提示词变体、灵感抽卡、提示词库、或编辑框下面的「＋ 加入批量清单」添加。": "Empty. Add prompts from variations, the inspiration deck, your prompt library, or “+ Add to batch” under the editor.",
  "全部生成": "Generate all", "套用产品": "On product", "变体": "Variation", "抽卡": "Deck", "编辑框": "Editor", "提示词库": "Prompt library",

  // ---- 结果 / 任务 ----
  "最近结果": "Recent results", "全部生图记录": "All generations",
  "排队中": "Queued", "生成中": "Generating", "已完成": "Done", "失败": "Failed", "已取消": "Cancelled", "提交中": "Submitting",
  "生成失败": "Failed", "☆ 收藏": "☆ Save", "复用": "Reuse", "☆ 收藏作品": "☆ Save work", "复制提示词": "Copy prompt",
  "再次保存": "Save again", "线上链接已过期": "Online link expired", "本地文件不受影响": "Local files are unaffected",
  "图片已被删除": "Image deleted", "提示词已复制": "Prompt copied", "已重新保存到本地": "Saved to your computer again",
  "还没有生成记录": "No generations yet",

  // ---- 视频 ----
  "在任意网页把鼠标停在视频上，点": "Hover over any video on the web and click",
  "「反推视频」": "“Reverse video”",
  "也可以上传本地视频（mp4 / mov / webm，50MB 以内），或者把视频拖到这里。上传的视频能连声音和口播一起分析。": "Or upload a video (mp4 / mov / webm, up to 50 MB) or drag one here. Uploaded videos are analyzed with audio and voice-over.",
  "或粘贴视频直链（.mp4 / .mov / .webm）": "Or paste a direct video link (.mp4 / .mov / .webm)",
  "点关键帧可以放大，或者把这一帧拿去做图片反推。": "Click a keyframe to zoom in, or reverse that frame as an image.",
  "视频反推": "Video reverse", "视频反推模型（Gemini 系列）": "Video model (Gemini family)",
  "分镜表": "Shot list", "复制全部分镜": "Copy all shots", "整体视频提示词": "Full video prompt",
  "整体提示词浓缩成 15 秒以内、一次生成的版本，适合 Seedance 2.5、Kling V4 这类模型；也可以用每个镜头的提示词分别生成后再剪辑。": "The full prompt is condensed into a single ≤15 s generation for models like Seedance 2.5 and Kling V4. You can also generate each shot separately and edit them together.",
  "口播 / 台词文案": "Voice-over / dialogue", "✓ 已就绪：模型会看完整视频（包括声音）": "✓ Ready: the model will watch the full video (with audio)",
  "来自记录（只有缩略图）": "From history (thumbnails only)", "放大": "Zoom", "图片反推": "Image reverse",
  "没有拆出分镜": "No shots found", "分镜已复制": "Shots copied", "文案已复制": "Script copied",
  "正在读取视频…": "Reading video…", "正在上传视频…": "Uploading video…", "正在截取关键帧…": "Capturing keyframes…",
  "正在下载完整视频…": "Downloading full video…", "下载中…": "Downloading…", "按关键帧分析": "analyzed from keyframes",
  "这条视频是加密流或无法下载，将用关键帧分析（没有声音）": "This video is a protected stream or can't be downloaded; keyframes will be analyzed (no audio)",
  "YouTube 视频：选择 Google 官方渠道的模型可以直接分析完整视频（含声音），其他渠道用关键帧": "YouTube video: pick a Google model to analyze the full video with audio; other channels use keyframes",
  "只支持 mp4 / mov / webm 视频": "Only mp4 / mov / webm videos are supported",
  "请粘贴 http(s) 开头的视频链接": "Paste a link starting with http(s)",
  "这是流媒体链接（m3u8），不能直接下载。可以打开这个视频的网页，用「反推视频」按钮取关键帧。": "This is a streaming (m3u8) link and can't be downloaded. Open the video's page and use the “Reverse video” button to capture keyframes.",
  "这个链接不是视频文件": "This link isn't a video file", "视频下载失败": "Video download failed",
  "浏览器无法解码这个视频，换成 H.264 编码的 mp4 试试": "The browser can't decode this video; try an H.264 mp4",
  "读取视频超时": "Timed out reading the video", "没有可分析的视频画面": "No frames to analyze",
  "视频反推只能用 Gemini 系列模型，请在上面换一个": "Video reverse needs a Gemini model; pick one above",
  "已把这一帧设为参考图，可以反推了": "Frame set as the reference image — ready to reverse",
  "这条是历史记录，只保存了小尺寸关键帧，重新反推的效果会差一些。继续吗？": "This is a history entry with small keyframes only, so results may be weaker. Continue?",
  "视频反推记录": "Video reverse history", "搜索视频类型、提示词、来源网站…": "Search video type, prompt, site…",
  "载入查看": "Open", "删除这条视频反推记录？": "Delete this video reverse entry?", "还没有视频反推记录": "No video reverses yet",
  "本地视频": "Local video", "视频上传成功但没有返回链接": "Upload succeeded but no link was returned",
  "视频超过 50MB": "Video exceeds 50 MB", "视频超过 50MB 上限": "Video exceeds the 50 MB limit",
  "Google 处理视频失败": "Google failed to process the video", "Google 没有返回上传地址": "Google returned no upload URL",
  "找不到刚才的视频，请重新点一次「反推视频」": "Can't find that video — click “Reverse video” again",
  "截取关键帧失败": "Failed to capture keyframes",
  "没有截到画面。视频可能有版权保护（会显示黑屏），或者被其他元素挡住了": "No frames captured. The video may be DRM-protected (black frames) or covered by other elements",
  "只支持能直接打开的 mp4 / mov / webm 链接，m3u8 这类流媒体不支持": "Only direct mp4 / mov / webm links are supported; streams like m3u8 aren't",

  // ---- 灵感 ----
  "灵感抽卡台": "Inspiration deck", "全部重抽": "Redraw all",
  "从关键词库里随机抽词，点 🔒 锁定喜欢的，其余重抽。关键词来自网页上的「划词收藏」和反推结果里的「＋词」。": "Draws random keywords from your library. Lock 🔒 the ones you like and redraw the rest. Keywords come from text you save on web pages and “+Kw” in reverse results.",
  "关键词库里的词不够时，用内置词补充": "Fill in with built-in keywords when the library is short",
  "补充要求（可选），如：主体换成我的产品 / 竖版海报": "Extra instructions (optional), e.g. use my product as the subject / vertical poster",
  "直接拼成提示词（免费）": "Combine as-is (free)", "AI 写成完整提示词": "Write a full prompt with AI",
  "直接组合": "Direct combination", "☆ 收藏": "☆ Save",
  "连抽多组": "Multi-draw", "保留锁定的词，其余维度每组重新抽，AI 一次写好全部提示词，直接加入批量清单。": "Keeps locked keywords and redraws the rest for each set; AI writes all prompts at once and adds them to the batch list.",
  "连抽并加入批量": "Draw & add to batch", "库里还没有": "none in library", "没有可抽的词": "Nothing to draw", "· 内置": "· built-in",
  "解锁": "Unlock", "锁定": "Lock", "重抽这一项": "Redraw this one",

  // ---- 素材 ----
  "关键词": "Keywords", "提示词": "Prompts", "作品": "Works", "色卡": "Palettes",
  "添加产品": "Add product", "编辑产品": "Edit product", "产品名称": "Product name", "如：白色陶瓷马克杯": "e.g. White ceramic mug",
  "产品描述（可选，越具体越不容易变形）": "Description (optional — the more specific, the less distortion)",
  "如：哑光白色陶瓷杯身，原木色把手，杯身正面有黑色小 logo": "e.g. Matte white ceramic body, natural wood handle, small black logo on the front",
  "产品参考图（建议 1–4 张：正面、侧面、细节）": "Product photos (1–4 recommended: front, side, detail)",
  "+ 添加图片": "+ Add photos", "保存产品": "Save product", "取消编辑": "Cancel", "我的产品": "My products",
  "去生成": "Use", "产品已保存": "Product saved", "请填写产品名称": "Enter a product name", "请至少添加 1 张产品图": "Add at least one product photo",
  "还没有产品。添加后可以把网上看到的风格一键套用到你的产品上。": "No products yet. Add one to apply any style you find online to your own product.",
  "还没有产品，先去产品库添加": "No products yet — add one in the library",
  "关键词库": "Keyword library", "AI 整理未分类": "Sort unsorted with AI", "手动添加关键词，回车保存": "Add a keyword, press Enter",
  "搜索关键词": "Search keywords", "在网页上选中文字时，显示「＋ 收藏关键词」按钮": "Show the “+ Save keyword” button when selecting text on web pages",
  "关闭按钮后，仍然可以右键选中的文字 →「收藏为关键词」。": "With the button off, you can still right-click selected text → “Save as keyword”.",
  "分类中…": "Sorting…", "已经在库里了": "Already in the library", "已添加，正在自动分类": "Added — sorting automatically",
  "没有需要整理的关键词": "Nothing to sort",
  "搜索提示词": "Search prompts", "手动": "Manual", "反推": "Reverse",
  "作品收藏": "Saved works", "在生成结果上点「☆ 收藏作品」，图片会单独存一份，线上链接过期后也还能看。": "Click “☆ Save work” on a result to keep a copy that survives after online links expire.",
  "做参考图": "Use as ref", "还没有收藏作品": "No saved works yet", "删除这张收藏？（本地下载的文件不受影响）": "Delete this saved work? (Downloaded files are unaffected)",
  "已收藏到作品": "Saved to works", "这张已经收藏过了": "Already saved", "正在收藏…": "Saving…", "线上图片已过期": "the online image has expired",
  "已设为参考图，可以反推或复刻": "Set as reference — ready to reverse or remake", "提示词已放进编辑框": "Prompt moved to the editor",
  "色卡册": "Palette book", "在创作页参考图下方点「收藏这组色卡」就会存到这里。点「用于生成」，可以把这组色卡套用到任何提示词或产品上。": "Palettes saved with “Save palette” on the Create tab appear here. “Use” applies one to any prompt or product.",
  "用于生成": "Use", "复制色值": "Copy hex", "还没有收藏的色卡": "No saved palettes yet", "色值已复制": "Hex copied",
  "已收藏到色卡册": "Saved to palette book", "给这组色卡起个名字": "Name this palette", "色卡册：": "Book: ",
  "已收藏到提示词库": "Saved to prompt library", "这条提示词已经收藏过了": "Already saved", "已收藏到关键词库": "Saved to keywords",
  "已经在关键词库里了": "Already in keywords", "提示词是空的": "The prompt is empty",

  // ---- 记录 ----
  "图片反推": "Image", "视频反推": "Video", "生图记录": "Generations",
  "搜索提示词、风格、来源网站…": "Search prompt, style, site…", "载入到创作": "Open in Create", "详情": "Details", "收起": "Collapse",
  "图片": "Image", "已载入，可以直接生成": "Loaded — ready to generate", "清除失败记录": "Clear failed",
  "生成的图片会自动保存到「下载」文件夹里的子文件夹。线上链接 1–3 天后失效，本地文件不受影响。": "Images save automatically to a subfolder of Downloads. Online links expire after 1–3 days; local files are unaffected.",
  "反推记录": "Reverse history",

  // ---- 设置 ----
  "至少填一个。Key 只保存在你这台电脑的浏览器里，请求直接从浏览器发给对应的服务商，不经过任何中间服务器。": "Fill in at least one. Keys stay in this browser on your computer; requests go straight to the provider with no server in between.",
  "APIMart（一个 Key 调用全部模型，包括 Seedream、Kling 等）": "APIMart (one key for every model, including Seedream, Kling and more)",
  "Google 官方（Gemini 反推、视频反推、Nano Banana 生图）": "Google (Gemini reverse, video reverse, Nano Banana images)",
  "OpenAI 官方（GPT 反推、GPT-Image 生图）": "OpenAI (GPT reverse, GPT-Image images)",
  "创建。可以直接分析公开的 YouTube 视频。": " — can analyze public YouTube videos directly.",
  "在": "Create at", "创建": "", "APIMart 接口地址（高级）": "APIMart endpoint (advanced)",
  "保存与习惯": "Saving & preferences", "保存文件夹（在「下载」目录下）": "Save folder (inside Downloads)",
  "生成完成后自动保存到本地": "Save results to my computer automatically", "同时保存一份提示词 .txt": "Also save the prompt as .txt",
  "默认使用的提示词语言": "Default prompt language", "英文（细节更稳）": "English (more reliable detail)",
  "提示：Chrome 设置里如果开了「下载前询问每个文件的保存位置」，每张图都会弹窗，建议关掉。": "Tip: if Chrome asks where to save each download, you'll get a dialog per image — turn that setting off.",
  "恢复默认列表": "Restore defaults", "文本模型（写变体、关键词分类、抽卡组合）": "Text model (variations, keyword sorting, deck prompts)",
  "从 APIMart 同步最新模型": "Sync latest models from APIMart",
  "会列出你的账号现在能用的看图模型（用于反推）和生图模型，点「添加」就能出现在下拉框里。": "Lists the vision models (for reversing) and image models your APIMart account can use. Click “Add” to put them in the menus.",
  "反推可用（支持看图）": "For reversing (vision)", "生图可用": "For generation", "没有匹配的模型": "No matching models",
  "已在列表": "Added", "手动编辑模型列表（高级）": "Edit model lists manually (advanced)",
  "JSON 格式。生图模型字段：ratios 比例、resolutions 清晰度（空数组表示不传）、maxRefs 参考图上限、refsAsUrl 是否需要先上传参考图。": "JSON. Image model fields: ratios, resolutions (empty = not sent), maxRefs (reference limit), refsAsUrl (upload references first).",
  "生图模型": "Image models", "保存设置": "Save settings", "已保存": "Saved",
  "模型列表格式不对：需要是 JSON 数组，每项至少有 id。": "Invalid model list: it must be a JSON array and each item needs an id.",
  "已恢复内置模型列表": "Built-in model list restored", "恢复成内置的模型列表？你手动添加的模型会被移除。": "Restore the built-in model list? Models you added will be removed.",
  "备份与迁移": "Backup & transfer",
  "把全部数据导出成一个文件：设置和 API Key、产品、关键词、提示词、色卡、图片和视频反推记录、生图记录、收藏的作品。换电脑、换插件文件夹或者重装之后，导入就能恢复。": "Export everything to one file: settings and API keys, products, keywords, prompts, palettes, image and video reverse history, generations and saved works. Import it after switching computers or reinstalling.",
  "⚠️ 备份文件里有你的 API Key，不要发给别人。": "⚠️ Backups contain your API keys — don't share them.",
  "导出全部数据": "Export all data", "导入备份": "Import backup", "导出中…": "Exporting…", "正在导入…": "Importing…",
  "导入完成，正在刷新…": "Imported — reloading…", "这不是有效的备份文件": "This isn't a valid backup file", "这不是 Lens 的备份文件": "This isn't a backup from this extension",
  "当前插件里的数据会被覆盖。": "Current data in the extension will be replaced.",
  "界面语言": "Language", "请先填写并保存 API Key": "Fill in and save an API key first",

  // ---- 网页、右键菜单、背景 ----
  "反推这张图片的提示词": "Reverse this image's prompt", "反推这条视频的分镜和提示词": "Reverse this video's shots and prompts",
  "反推视频": "Reverse video", "设为姿势参考图": "Set as pose reference", "＋ 收藏关键词": "+ Save keyword",
  "拖入的图片": "Dropped image", "粘贴的图片": "Pasted image", "本地图片": "Local image", "不是图片文件": "Not an image file",
  "还没有可用的参考图": "No reference image yet", "当前没有参考图": "No reference image right now", "还没有可用的姿势图": "No pose image yet",
  "姿势还在解析中，稍等几秒": "Pose is still being analyzed — wait a moment",
  "姿势还没有解析成功，点「重新解析」": "Pose analysis hasn't succeeded — click “Re-analyze”",
  "勾选了参考色卡，但还没有可用的色卡": "Palette is on, but there's no palette yet",
  "勾选了姿势参考，但还没有设置姿势图": "Pose reference is on, but no pose image is set",
  "提示词是空的，先反推或手动输入": "The prompt is empty — reverse an image or type one",
  "请先在「素材 → 产品」里添加产品并选中": "Add and select a product in Library → Products first",
  "这个产品还没有参考图": "This product has no photos yet",
  "这个反推模型对应的 API Key 还没填，请到「设置」里填写": "This reverse model's API key is missing — add it in Settings",
  "这个模型走 Google 官方接口，请先在「设置」里填写 Google API Key": "This model uses Google directly — add a Google API key in Settings",
  "这个模型走 OpenAI 官方接口，请先在「设置」里填写 OpenAI API Key": "This model uses OpenAI directly — add an OpenAI API key in Settings",
  "还没有填写 APIMart API Key，请到「设置」里填写": "No APIMart API key — add it in Settings",
  "请先在设置里填写这个模型对应的 API Key": "Add the API key for this model in Settings",
  "请先在设置里填写文本模型对应的 API Key": "Add the API key for the text model in Settings",
  "提交被中断，请重新生成": "Submission was interrupted — please generate again",
  "模型没有返回内容": "The model returned nothing", "模型没有返回文字": "The model returned no text",
  "模型返回的格式不对，请重试一次": "The model's output was malformed — try again",
  "模型没有按格式返回结果，请重试": "The model's output was malformed — try again",
  "没有生成出变体，请重试": "No variations came back — try again", "没有写出提示词，请重试": "No prompts came back — try again",
  "没有解析出姿势，换一张人物更清楚的图试试": "Couldn't read a pose — try an image with a clearer figure",
  "参考图上传成功但没有返回链接": "Reference upload succeeded but returned no link",
  "OpenAI 没有返回图片": "OpenAI returned no image", "Google 没有返回图片": "Google returned no image",
  "这个任务没有可下载的图片": "This task has no images to download", "这个地址不是图片": "This URL isn't an image",
  "没有选中文字": "No text selected", "关键词分类失败": "Keyword sorting failed",
  "（API Key 无效）": " (invalid API key)", "（余额不足，请到 APIMart 充值）": " (insufficient balance — top up on APIMart)",
  "（请求太频繁，稍后再试）": " (rate limited — try again shortly)", "（未填 Key）": " (no key)",
  "生成失败": "Generation failed",

  // ---- 模型名里的说明 ----
  "Gemini 4 Hydrogen（最新，快，推荐）": "Gemini 4 Hydrogen (latest, fast, recommended)",
  "Gemini 4 Carbon（Google 最强，较慢）": "Gemini 4 Carbon (most capable, slower)",
  "Gemini 4 Carbon（Google 最强）": "Gemini 4 Carbon (most capable)",
  "Gemini 3.8 Flash（最便宜）": "Gemini 3.8 Flash (cheapest)",
  "GPT-6.1 Terra（擅长视觉推理）": "GPT-6.1 Terra (strong visual reasoning)",
  "GPT-6.2 Sol（OpenAI 最新）": "GPT-6.2 Sol (OpenAI latest)",
  "GPT-Image-2.6 Flare（OpenAI 最新）": "GPT-Image-2.6 Flare (OpenAI latest)",
  "GPT-Image-2.6 Sunburst（精修编辑）": "GPT-Image-2.6 Sunburst (precise edits)",
  "Nano Banana 2.1（Google）": "Nano Banana 2.1 (Google)",
  "Seedream 5.5（豆包）": "Seedream 5.5 (ByteDance)",
  "MiniMax H3（4K 价格约 3 倍）": "MiniMax H3 (4K costs ~3×)",
  "FLUX 3（Black Forest Labs）": "FLUX 3 (Black Forest Labs)",
  "Kling V4 图像（可灵，最高 8K）": "Kling V4 Image (up to 8K)",
  "Wan 2.7 Pro（通义万相）": "Wan 2.7 Pro (Alibaba)",
  "Qwen Image 3.0 Pro（擅长文字排版）": "Qwen Image 3.0 Pro (great with text)",
  "MAI-Image-2.7（微软）": "MAI-Image-2.7 (Microsoft)",
  "混元 Image 3.5 Preview（腾讯）": "Hunyuan Image 3.5 Preview (Tencent)",
  "Grok Imagine 2.0（xAI）": "Grok Imagine 2.0 (xAI)",
  "Muse Image（Meta）": "Muse Image (Meta)",

  // ---- 补充 ----
  "内置": "built-in", "Google 官方": "Google", "OpenAI 官方": "OpenAI", "APIMart 中转": "APIMart",
  "收藏到关键词库": "Save to keywords", "把提示词放进编辑框": "Put the prompt in the editor", "查看原图": "View original",
  "处理中": "Processing", "处理中…": "Processing…", "姿势": "Pose", "色卡 ": "Palette",
  "风格提示词（套用到产品用，英文）": "Style prompt (for applying to products)", "风格提示词（中文）": "Style prompt (Chinese)", "配色": "Colors",
  "没有找到匹配的记录": "No matching entries", "没有匹配的关键词": "No matching keywords", "没有匹配的提示词": "No matching prompts",
  "还没有反推记录。每次反推完成后会自动保存在这里。": "No reverses yet. Every reverse is saved here automatically.",
  "还没有关键词。在任意网页选中文字，点「＋ 收藏关键词」就会存到这里。": "No keywords yet. Select text on any web page and click \u201c+ Save keyword\u201d to collect it here.",
  "还没有收藏。在反推结果、变体、抽卡结果、编辑框或生图记录上点「☆ 收藏」。": "Nothing saved yet. Click \u201c☆ Save\u201d on a reverse result, variation, deck result, the editor or a generation.",
  "还没有视频反推记录": "No video reverses yet", "详情图": "Product image", "复刻风格": "Remake style", "套用到产品": "Apply to product",
  "已放进编辑框": "Moved to the editor", "收藏作品": "Save work", "收藏的作品": "Saved works", "质量：": "Quality: ",
  "还没有填写 API Key，请到面板「设置」里填写": "No API key yet — add one in the panel's Settings",
  "这个模型不是官方渠道": "This model isn't an official channel", "视频不在可见区域内": "The video isn't visible on screen",
  "还没有可用的视频": "No video available yet", "正在截取关键帧": "Capturing keyframes", "写入被中断": "Write was interrupted",
  "网络错误": "network error", "分类中…": "Sorting…", "手动": "Manual", "色卡": "Palettes", "反推生图": "Lens",
  "＋ 添加图片": "+ Add photos", "Language · 界面语言": "Language", "点击复制": "Click to copy", "字幕：": "Text: ", "声音：": "Audio: ", "画面：": "Visual: ", "转场：": "Cut: "
};

// 带变量的文字：[正则, 替换函数(匹配结果, 递归翻译)]
const PATTERNS = [
  [/^(\d+) 张参考图$/, m => `${m[1]} photo${m[1] === "1" ? "" : "s"}`],
  [/^质量(.+)$/, (m, tr) => `Quality ${tr(m[1])}`],
  [/^(排队中|生成中|处理中|提交中) (\d+)%$/, (m, tr) => `${tr(m[1])} ${m[2]}%`],
  [/^· 已保存 (\d+) 张$/, m => `· ${m[1]} saved`],
  [/^点击复制 (#[0-9a-fA-F]{3,8})([\s\S]*)$/, m => `Click to copy ${m[1]}${m[2]}`],
  [/^第 1–(\d+) 张$/, m => `#1–${m[1]}`],
  [/^第 1 张$/, () => "#1"],
  [/^画面：(.*)$/, m => `Visual: ${m[1]}`],
  [/^构图：(.*)$/, m => `Composition: ${m[1]}`],
  [/^色彩：(.*)$/, m => `Color: ${m[1]}`],
  [/^动态：(.*)$/, m => `Motion: ${m[1]}`],
  [/^(.+)风格$/, (m, tr) => /[\u4e00-\u9fff]/.test(m[1]) ? null : `${m[1]} style`],
  [/^图片下载失败（网络错误），可以把图片另存后拖进面板$/, () => "Image download failed (network error) — save it and drag it into the panel"],
  [/^（共 (\d+) 条）$/, m => `(${m[1]} total)`],
  [/^（共 (\d+) 个）$/, m => `(${m[1]} total)`],
  [/^（共 (\d+) 张）$/, m => `(${m[1]} total)`],
  [/^（共 (\d+) 组）$/, m => `(${m[1]} total)`],
  [/^（(\d+) 条）$/, m => `(${m[1]})`],
  [/^（(\d+) 个镜头）$/, m => `(${m[1]} shots)`],
  [/^（找到 (\d+) 条 \/ 共 (\d+) 条）$/, m => `(${m[1]} of ${m[2]})`],
  [/^共 (\d+) 条 × 每条 (\d+) 张 = (\d+) 张$/, m => `${m[1]} prompts × ${m[2]} each = ${m[3]} images`],
  [/^全部生成（(\d+) 张）$/, m => `Generate all (${m[1]} images)`],
  [/^提交中 (\d+)\/(\d+)…$/, m => `Submitting ${m[1]}/${m[2]}…`],
  [/^正在写 (\d+) 组…$/, m => `Writing ${m[1]} sets…`],
  [/^正在截取关键帧 (\d+)\/(\d+)…$/, m => `Capturing keyframes ${m[1]}/${m[2]}…`],
  [/^将发送 (\d+) 张参考图(.*)$/, (m, tr) => `Sending ${m[1]} reference image${m[1] === "1" ? "" : "s"}${tr(m[2])}`],
  [/^，超过该模型上限 (\d+) 张$/, m => ` — over this model's limit of ${m[1]}`],
  [/^参考图 (\d+) 张，超过该模型上限 (\d+) 张$/, m => `${m[1]} reference images exceed this model's limit of ${m[2]}`],
  [/^自动 (.+)$/, m => `Auto ${m[1]}`],
  [/^原图 (\d+)×(\d+)，自动选择 (.+)$/, m => `Original ${m[1]}×${m[2]}, auto-picked ${m[3]}`],
  [/^没有参考图时默认 (.+)$/, m => `Defaults to ${m[1]} without a reference image`],
  [/^时长 (.+)$/, m => `Duration ${m[1]}`],
  [/^✓ 已就绪：用 (\d+) 张关键帧分析$/, m => `✓ Ready: ${m[1]} keyframes will be analyzed`],
  [/^上传失败（(.*)），将用关键帧分析（没有声音）$/, (m, tr) => `Upload failed (${tr(m[1])}); keyframes will be analyzed instead (no audio)`],
  [/^上传失败：(.*)$/, (m, tr) => `Upload failed: ${tr(m[1])}`],
  [/^来源：(.*)$/, m => `Source: ${m[1]}`],
  [/^＋ 色卡：(.*)$/, (m, tr) => `+ Palette: ${tr(m[1])}`],
  [/^＋ 姿势参考（(线稿|原图|仅文字)）$/, m => `+ Pose (${{ 线稿: "line art", 原图: "original", 仅文字: "text only" }[m[1]]})`],
  [/^已解析（(\d+) 人）$/, m => `Analyzed (${m[1]} ${m[1] === "1" ? "person" : "people"})`],
  [/^已解析$/, () => "Analyzed"],
  [/^解析失败：(.*)$/, (m, tr) => `Analysis failed: ${tr(m[1])}`],
  [/^(.+)（未填 Key）$/, (m, tr) => `${tr(m[1])} (no key)`],
  [/^(.+)（(\d+) 张图）$/, m => `${m[1]} (${m[2]} photo${m[2] === "1" ? "" : "s"})`],
  [/^色卡册：(.*)$/, m => `Book: ${m[1]}`],
  [/^已复制 (.+)$/, m => `Copied ${m[1]}`],
  [/^已添加 (.+)$/, m => `Added ${m[1]}`],
  [/^已加入批量清单（共 (\d+) 条）$/, m => `Added to batch (${m[1]} total)`],
  [/^只加入了 (\d+) 条（上限 (\d+) 条）$/, m => `Only ${m[1]} added (limit ${m[2]})`],
  [/^批量清单最多 (\d+) 条，先生成或清掉一些$/, m => `The batch list holds up to ${m[1]} — generate or clear some first`],
  [/^已提交 (\d+) 条，结果会陆续出现在「最近结果」里$/, m => `Submitted ${m[1]} — results will appear in Recent results`],
  [/^第 (\d+) 条：(.*)$/, (m, tr) => `#${m[1]}: ${tr(m[2])}`],
  [/^已收藏「(.*)」，正在自动分类$/, m => `Saved “${m[1]}” — sorting automatically`],
  [/^「(.*)」已经在关键词库里了$/, m => `“${m[1]}” is already in your keywords`],
  [/^已整理 (\d+) 个关键词$/, m => `Sorted ${m[1]} keywords`],
  [/^生成时会参考「(.*)」$/, m => `Generations will use “${m[1]}”`],
  [/^整理失败：(.*)$/, (m, tr) => `Sorting failed: ${tr(m[1])}`],
  [/^收藏失败：(.*)$/, (m, tr) => `Save failed: ${tr(m[1])}`],
  [/^添加失败：(.*)$/, (m, tr) => `Add failed: ${tr(m[1])}`],
  [/^导入失败：(.*)$/, (m, tr) => `Import failed: ${tr(m[1])}`],
  [/^导出失败：(.*)$/, (m, tr) => `Export failed: ${tr(m[1])}`],
  [/^读取 (.*) 失败：(.*)$/, (m, tr) => `Couldn't read ${m[1]}: ${tr(m[2])}`],
  [/^改动：(.*)$/, m => `Change: ${m[1]}`],
  [/^字幕：(.*)$/, m => `Text: ${m[1]}`],
  [/^声音：(.*)$/, m => `Audio: ${m[1]}`],
  [/^转场：(.*)$/, m => `Cut: ${m[1]}`],
  [/^库里 (\d+) 个$/, m => `${m[1]} in library`],
  [/^(全部|风格|主体|构图|色彩|动态|其他|未分类) (\d+)$/, (m, tr) => `${tr(m[1])} ${m[2]}`],
  [/^已导出（(.*)MB）：(.*)。文件在「下载 \/ (.*) \/ 备份」里。$/, (m, tr) => `Exported (${m[1]} MB): ${tr(m[2])}. Saved in Downloads / ${m[3]} / 备份.`],
  [/^产品 (\d+) 个、关键词 (\d+) 个、提示词 (\d+) 条、色卡 (\d+) 组、图片反推 (\d+) 条、视频反推 (\d+) 条、生图记录 (\d+) 条、收藏作品 (\d+) 张$/,
    m => `${m[1]} products, ${m[2]} keywords, ${m[3]} prompts, ${m[4]} palettes, ${m[5]} image reverses, ${m[6]} video reverses, ${m[7]} generations, ${m[8]} saved works`],
  [/^这个模型走 (.*)，请先到「设置」里填写对应的 API Key$/, m => `This model uses ${m[1]} — add that API key in Settings`],
  [/^请先到「设置」里填写 (.*) API Key$/, m => `Add your ${m[1]} API key in Settings`],
  [/^文本模型走 (.*)，请先在「设置」里填写对应的 API Key（或在设置里换一个文本模型）$/, m => `The text model uses ${m[1]} — add that key in Settings (or choose another text model)`],
  [/^(.*) 只支持文字生图，请取消参考图$/, m => `${m[1]} is text-to-image only — turn off reference images`],
  [/^HTTP (\d+)(（[^）]*）)?：(.*)$/, (m, tr) => `HTTP ${m[1]}${m[2] ? tr(m[2]) : ""}: ${m[3]}`],
  [/^接口返回了非 JSON 内容（HTTP (\d+)）：(.*)$/, m => `Non-JSON response (HTTP ${m[1]}): ${m[2]}`],
  [/^图片下载失败（(.*)），可以把图片另存后拖进面板$/, m => `Image download failed (${m[1]}) — save it and drag it into the panel`],
  [/^下载失败（HTTP (\d+)）$/, m => `Download failed (HTTP ${m[1]})`],
  [/^视频有 ([\d.]+)MB，超过 50MB 上限.*$/, m => `The video is ${m[1]} MB, over the 50 MB limit. Compress or trim it, or play it on a web page and use “Reverse video” for keyframes.`],
  [/^等待超时（10 分钟），可到 APIMart 后台查看任务 (.*)$/, m => `Timed out after 10 minutes — check task ${m[1]} on APIMart`],
  [/^查询任务状态失败：(.*)$/, (m, tr) => `Couldn't check task status: ${tr(m[1])}`],
  [/^提交成功但没有拿到任务 ID：(.*)$/, m => `Submitted but no task ID returned: ${m[1]}`],
  [/^模型没有返回文字（(.*)）$/, m => `The model returned no text (${m[1]})`],
  [/^视频 · (.*)$/, m => `Video · ${m[1]}`],
  [/^删除「(.*)」？$/, m => `Delete “${m[1]}”?`],
  [/^删除产品「(.*)」？$/, m => `Delete product “${m[1]}”?`],
  [/^删除色卡「(.*)」？$/, m => `Delete palette “${m[1]}”?`],
  [/^清空批量清单里的 (\d+) 条？$/, m => `Clear ${m[1]} items from the batch list?`],
  [/^清空全部 (\d+) 条反推记录？清空后无法恢复。$/, m => `Delete all ${m[1]} reverse entries? This can't be undone.`],
  [/^将一次生成 (\d+) 张图，会按 APIMart 的价格扣费。确定继续吗？$/, m => `This will generate ${m[1]} images and bill your API account. Continue?`],
  [/^用这个备份（(.*)）替换当前全部数据吗？\n\n备份里有：(.*)\n\n当前插件里的数据会被覆盖。$/s,
    (m, tr) => `Replace all current data with this backup (${m[1]})?\n\nIt contains: ${tr(m[2])}\n\nCurrent data in the extension will be replaced.`]
];

function exact(s) {
  if (Object.prototype.hasOwnProperty.call(EN, s)) return EN[s];
  return null;
}

export function tr(text) {
  if (LANG !== "en" || !text || !/[一-鿿（）「」：，]/.test(text)) return text;
  const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0];
  const s = text.trim();
  if (!s) return text;
  let out = exact(s);
  if (out === null) {
    for (const [re, fn] of PATTERNS) {
      const m = s.match(re);
      if (m) { const r = fn(m, tr); if (r != null) { out = r; break; } }
    }
  }
  if (out === null && s.includes("\n")) {
    const parts = s.split("\n").map(x => tr(x));
    if (parts.join("\n") !== s) out = parts.join("\n");
  }
  if (out === null && s.includes(" · ")) {
    const parts = s.split(" · ").map(x => tr(x));
    if (parts.join(" · ") !== s) out = parts.join(" · ");
  }
  return out === null ? text : lead + out + trail;
}

// 代码里直接用：t("中文", { n: 3 }) —— 先按中文填变量，再整体翻译
export function t(zh, vars) {
  let s = zh;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return tr(s);
}

// ---------------- 自动翻译面板 DOM ----------------

const ATTRS = ["placeholder", "title", "label"];
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT"]);

function translateNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const p = node.parentElement;
    if (!p || SKIP.has(p.tagName) || p.closest("[data-raw]")) return;
    const next = tr(node.nodeValue);
    if (next !== node.nodeValue) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || SKIP.has(node.tagName)) {
    if (node.nodeType === Node.ELEMENT_NODE) translateAttrs(node);
    return;
  }
  if (node.hasAttribute("data-raw")) return;
  translateAttrs(node);
  for (const child of node.childNodes) translateNode(child);
}

function translateAttrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute?.(a);
    if (v) { const n = tr(v); if (n !== v) el.setAttribute(a, n); }
  }
}

export function startAutoTranslate(root = document.body) {
  if (LANG !== "en") return;
  document.documentElement.lang = "en";
  translateNode(root);
  const obs = new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === "characterData") translateNode(m.target);
      else if (m.type === "attributes") translateAttrs(m.target);
      else m.addedNodes.forEach(translateNode);
    }
  });
  obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  // 原生弹窗也翻译
  const c = window.confirm.bind(window), p = window.prompt.bind(window);
  window.confirm = msg => c(tr(String(msg)));
  window.prompt = (msg, def) => p(tr(String(msg)), def);
}
