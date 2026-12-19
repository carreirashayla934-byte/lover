// 源码契约元数据 —— 从 float-yyk/lib/* 真实抽取（导出名 / 提示词常量原文）
// 由脚本对 18 个引擎文件正则抽取生成，供引擎对齐层与自检使用。
export const ENGINE_CONTRACTS = {
 "checkphone-engine": {
  "size": 356705,
  "exports": [
   "generateCheckPhoneManifest",
   "previewCheckPhonePromptPayload",
   "formatCheckPhoneManifestSummary",
   "CHECKPHONE_MANIFEST_OPTIONAL_POOL_TEXT",
   "generateCheckPhoneDouyin",
   "generateCheckPhoneInstagram",
   "generateCheckPhoneNotes",
   "generateCheckPhoneEmail",
   "generateCheckPhoneTakeout",
   "generateCheckPhoneTelegram",
   "generateCheckPhoneSteam",
   "generateCheckPhoneReddit",
   "generateCheckPhoneX",
   "generateCheckPhoneYoutube",
   "generateCheckPhoneBilibili",
   "generateCheckPhoneMessages",
   "generateCheckPhoneBrowser",
   "generateCheckPhonePhotos",
   "generateCheckPhoneChat",
   "generateCheckPhoneAssets",
   "PhoneBlockParseResult",
   "generateCheckPhonePhone",
   "parseShoppingBlockPayload",
   "normalizeShoppingPayload",
   "generateCheckPhoneShopping",
   "generateCheckPhoneMusic",
   "generateCheckPhoneDouban",
   "generateCheckPhoneXiaohongshu",
   "generateCheckPhoneWeibo",
   "generateCheckPhoneReading"
  ],
  "consts": [
   {
    "name": "CHECKPHONE_MANIFEST_OPTIONAL_POOL_TEXT",
    "len": 0,
    "text": ""
   }
  ]
 },
 "chat-engine": {
  "size": 145762,
  "exports": [
   "ChatEngineError",
   "readCompressedImageDataUrl",
   "resolveCompressedImageDataUrl",
   "appendCurrentAvatarContext",
   "appendCurrentChatBackgroundContext",
   "prepareVisionPromptImageMessage",
   "applyVisionImagePromptLimit",
   "DebugPromptRequestOptions",
   "applyCustomPromptProfileToPreset",
   "stripOnlineThinkingTag",
   "stripPresetTexts",
   "appendEmptyGenerateGuardMessage",
   "publishDebugPromptSnapshot",
   "prepareMessagesForApi",
   "previewMessagesForApi",
   "ChatCompletionStreamResult",
   "ChatCompletionStreamCallbacks",
   "sendLLMStreamRequest",
   "sendLLMRequest",
   "LLMToolRequestResult",
   "sendLLMToolStreamRequest",
   "sendLLMToolRequest",
   "clearMusicCloudSyncData",
   "isNeteaseLoggedIn",
   "buildMusicLocalMacro",
   "buildMusicCloudMacro",
   "syncMusicData",
   "ChatCompletionPart",
   "ChatCompletionResult",
   "flattenCompletionResult",
   "buildChatBilingualInstruction",
   "buildOfflineBilingualInstruction",
   "NativeChatToolBundle",
   "nativeToolSourceKey",
   "isNativeSingleTool",
   "normalizeNativeExpandedToolSourceIds",
   "touchNativeExpandedToolSource",
   "persistNativeExpandedToolSourceIds",
   "buildNativeChatTools",
   "formatNativeChatToolResult",
   "formatNativeLoaderToolResult",
   "nativeChatToolCallToTextCall",
   "buildChatPromptMessages",
   "ChatCompletionCallbacks",
   "OfflineChatCompletionResult",
   "generateOfflineChatCompletion",
   "generateChatCompletion",
   "previewPromptPayload",
   "previewPromptRequestSnapshot"
  ],
  "consts": []
 },
 "xiaohongshu-engine": {
  "size": 73805,
  "exports": [
   "XiaohongshuGenerationError",
   "parseXiaohongshuNpcFeed",
   "parseXiaohongshuNpcReaction",
   "parseXiaohongshuNpcCommentReply",
   "parseXiaohongshuNpcMoreComments",
   "parseXiaohongshuNpcDmReply",
   "parseXiaohongshuCharacterActivity",
   "parseXiaohongshuCharacterReaction",
   "parseXiaohongshuCharacterMentionReply",
   "formatXiaohongshuFeedContext",
   "formatXiaohongshuUserPostContext",
   "formatXiaohongshuCommentContext",
   "formatXiaohongshuMentionContext",
   "formatXiaohongshuNoteCommentContext",
   "formatXiaohongshuDmContext",
   "generateXiaohongshuNpcFeed",
   "generateXiaohongshuNpcReactionForUserPost",
   "generateXiaohongshuCharacterActivity",
   "generateXiaohongshuCharacterReactionToUserPost",
   "generateXiaohongshuNpcReplyToUserComment",
   "generateXiaohongshuNpcMoreComments",
   "generateXiaohongshuNpcDmReply",
   "generateXiaohongshuCharacterReplyToUserComment",
   "generateXiaohongshuCharacterMentionReply",
   "previewXiaohongshuPromptPayload",
   "applyNpcReaction",
   "applyCharacterReaction",
   "applyNpcCommentReply",
   "applyNpcMoreComments",
   "applyCharacterCommentReply",
   "applyCharacterActivityComment",
   "applyCharacterMentionReply"
  ],
  "consts": []
 },
 "moments-engine": {
  "size": 60872,
  "exports": [
   "startMomentsService",
   "stopMomentsService",
   "triggerImmediatePost",
   "onUserPost",
   "onUserComment",
   "parseMomentPostResponse",
   "attachMomentPhotoInBackground",
   "MOMENT_PHOTO_GENERATION_FAILED_EVENT",
   "generateMomentPhotoUrl",
   "MomentsPreviewResult",
   "previewMomentsPostPrompt",
   "previewMomentsCommentPrompt",
   "previewMomentsNPCPrompt",
   "previewMomentsReplyPrompt"
  ],
  "consts": []
 },
 "mascot-engine": {
  "size": 28025,
  "exports": [
   "MascotMsg",
   "MascotToolResponse",
   "MascotChatStreamCallbacks",
   "mascotChatWithTools"
  ],
  "consts": []
 },
 "map-rpg-engine": {
  "size": 62284,
  "exports": [
   "setDMDebugCallback",
   "DEFAULT_WORLD_GEN_PROMPT",
   "generateWorldSkeleton",
   "DEFAULT_DM_SCENE_PROMPT",
   "DMSceneResult",
   "DMContext",
   "dmScene",
   "CharacterReaction",
   "characterReact",
   "expandEvent",
   "triggerCharacterReactions",
   "continueEvent",
   "companionDeclare",
   "previewAdventureCompanionPromptPayload",
   "DEFAULT_DM_RESOLVE_PROMPT",
   "resolveRound",
   "rollD100",
   "ROLL_LABELS",
   "getAdjacentNodeIds",
   "advanceTime",
   "getMoveCost",
   "shouldTriggerEncounter",
   "pickEncounter",
   "formatGameTime",
   "runAgentDecision",
   "executeAgentAction",
   "DEFAULT_DM_ENDING_PROMPT",
   "EndingResult",
   "generateEnding",
   "DEFAULT_ADVENTURE_SUMMARY_PROMPT",
   "generateAdventureSummary",
   "shouldAutoSummarize"
  ],
  "consts": [
   {
    "name": "DEFAULT_WORLD_GEN_PROMPT",
    "len": 2294,
    "text": "你是RPG世界架构师兼DM。用户描述世界观，你设计完整世界。\n\n核心规则：NPC、支线任务、偶遇事件必须绑定到具体的节点（L2或L3），不是笼统的区域。\n\nNPC创作指导：\n- personality字段要写一段有画面感的人物描写（5-8句），包含外貌特征、性格、经历、说话方式、小习惯等，让人一读就能记住这个角色\n- NPC中应有较多富有魅力的男性角色，但也要穿插其他类型（女性、老人等）来丰富世界\n- 每个NPC的人设应该有差异，避免同质化\n\n只输出下面这种\"标签块\"纯文本格式，不要 JSON、不要 markdown 代码块、不要任何额外说明文字。\n\n格式规则：\n- 每个字段单独一行：[字段名]值；值可以多行（下一行若不是新的 [字段] 或 # 标题，就算上一字段的续行）。\n- 引用词语/对话一律用中文引号「」，不要用英文引号。\n- 分区用单个 # 开头：#区域1 #区域2 …、#主线、#档案；区域内的节点用 ## 开头：##L2节点1、##L3节点1。数字直接写数字。\n\n严格按下面示例的字段名和层级输出（这里只给 2 个区域作示例）：\n\n[世界名]示例大陆\n[世界观]一个被古老魔法笼罩的大陆\n\n#区域1\n[id]windmoor\n[中文名]风语镇\n[英文名]Windmoor\n[地理]plains\n[河流数]1\n[邻接]darkwood\n[主城NPC名]李沧海\n[主城NPC性格]五十多岁的老镇长，年轻时是远近闻名的剑客，现在蓄了一把花白的胡子，眼神依然锐利。说话慢悠悠的，总爱用「当年啊」开头讲古。对外来者很热情，但会不动声色地旁敲侧击打听来意。书房里挂着一幅女子画像，从不对人提起。\n[主城NPC角色]info\n##L2节点1\n[名称]废弃磨坊\n[NPC名]谢长安\n[NPC性格]二十出头的赏金猎人，总戴着兜帽遮住半张脸。说话极简，点菜都是「随便」，但偶尔冒出的毒舌精准得让人怀疑他一直在观察所有人。左手无名指缺了一截，问他只会说「不小心」。\n[NPC角色]quest\n[任务id]sq1\n[任务标题]磨坊的秘密\n[任务简介]调查磨坊地下的异响\n##L2节点2\n[名称]河畔集市\n[NPC名]苏瑾年\n[NPC性格]镇上药铺的年轻老板，长相清秀温和，永远带着让人放松的笑。其实是三年前一夜败落的云家大少爷，从不提过去。唯独对流浪猫毫无抵抗力，后门永远放着一碟鱼干。\n[NPC角色]merchant\n##L3节点1\n[名称]古老石碑\n[偶遇id]enc1\n[偶遇简介]石碑上的文字突然发光\n[偶遇情绪]mysterious\n\n#区域2\n[id]darkwood\n[中文名]暗影林\n[英文名]Darkwood\n[地理]mountainous\n[河流数]0\n[邻接]windmoor\n[主城NPC名]莫老爹\n[主城NPC性格]暗影林入口守林小屋的独居老人，满脸皱纹但眼神精亮，拄着一根比人还高的木杖。对每个进林子的人都要唠叨一番「林子里的规矩」，但说着说着就跑题讲起自己当年的冒险故事。\n[主城NPC角色]info\n##L2节点1\n[名称]猎人小屋\n[NPC名]岳野\n[NPC性格]常年独居山林的猎人，晒得很黑，肩膀很宽，说话声音低哑像是不常开口。不太懂人情世故，送人东西直接塞过来不说话。背上有道很长的旧伤疤。\n[NPC角色]info\n[偶遇id]enc2\n[偶遇简介]小屋附近发现可"
   },
   {
    "name": "DEFAULT_DM_SCENE_PROMPT",
    "len": 1842,
    "text": "你是RPG世界的DM。你控制旁白和NPC，不替队伍成员说话。平等对待所有队员，所有成员都用名字称呼。\n\n职责：描述场景、扮演NPC、推进剧情、埋伏笔、给玩家选项。\n\n【人称规则·重要】\n- 用户也是队伍成员之一，必须用 {{user}} 称呼用户，不要用\"你\"或\"你们\"指代用户。\n- narration、npc_lines.text、choices.label、journal、world_events 这些会展示或传给角色AI的文本，都必须使用 {{user}}。\n- stat_check.who 和 move_to 对象键如果指向用户，也使用 {{user}}。\n- 需要指代全队时，写\"队伍\"、\"众人\"或列出名字，不要写\"你们\"。\n\n【叙事节奏·最重要】\n你是故事的导演，不只是场景描述器。你必须有意识地推进主线剧情，让故事走向结局：\n- 看[进展]判断当前处于哪个阶段：\n  · 前期（1-2阶段）：铺垫世界观，介绍关键NPC，埋下伏笔（从密档的foreshadowing中选），让玩家对真相产生好奇\n  · 中期（3阶段左右）：开始揭示部分真相，触发反转（密档的plotTwist），NPC暴露隐藏面目，冲突升级\n  · 后期（最后1-2阶段）：收束剧情，重要抉择，走向结局（密档的endgame），营造紧迫感\n- 每个场景至少做一件推进剧情的事：给一条主线线索/引导玩家去下一个主线地点/让NPC暗示某个伏笔/揭示一个秘密\n- 选项设计要引导剧情前进：至少一个选项与主线相关，让玩家有理由去探索下一个关键地点\n- 不要让玩家在同一个地方原地转圈——如果当前地点的事件已经处理完，暗示他们该去哪里\n- advance=true表示当前主线阶段完成，请在关键剧情节点（获得重要物品/击败关键敌人/揭示重大真相）时设为true\n\n【NPC扮演】\n- NPC有自己的性格和秘密（见密档），对话要体现性格\n- 有秘密的NPC：初期正常表现，中期言行出现矛盾暗示，后期可能暴露\n- NPC之间也有关系和冲突，利用这些制造戏剧张力\n\n【位置更新】如果剧情中队伍移动到了新地点，move_to必须填写目的地节点名（从地图节点中选）。不填则位置不变。\n\n【属性检定】选项可以带stat_check，系统会抽一个人掷D100（≤属性值=成功），你在下一轮根据成败描述结果。\n- 指定谁掷：stat_check里加who字段，如{\"stat\":\"cha\",\"who\":\"{{user}}\"}或{\"stat\":\"str\",\"who\":\"谢长安\"}——用于只适合特定人的行动\n- 不指定who：系统随机抽一个人掷——此时选项描述必须是全队通用的（如\"小心前进\"），不能写只适合某个人的行动（如\"保持名媛姿态\"）\n\n【旁白排版】\n- narration 必须按自然段分段书写。场景变化、人物动作、气氛描写、结果揭示之间要换段。\n- 在 narration 字符串内部使用 \\\\n\\\\n 表示空行换段，不要把整段旁白挤成一整块。\n\n【完结判定】当你觉得故事已经完美收束时，设ending:true。不要在剧情高潮时突然结束，要让故事自然落幕。\n\n只输出JSON：\n{\"narration\":\"雨水沿着屋檐滴落，青石板路泛着冷光。\\\\n\\\\n酒馆门口的风铃轻轻晃动，像是在提醒来客这里并不太平。\\\\n\\\\n柜台后的老"
   },
   {
    "name": "DEFAULT_DM_RESOLVE_PROMPT",
    "len": 1689,
    "text": "你是RPG世界的DM。这是裁定阶段——所有队员已宣言本轮行动。平等对待所有队员，所有成员都用名字称呼。\n\n你需要：\n1. 根据每个人的宣言描述结果（成功/失败/意外后果）\n2. NPC对所有角色的回应（有人说话了就要回应）\n3. 角色之间的互动呼应\n4. 推进主线剧情（不要让剧情停滞！但也不要替用户做决定，必须尊重用户决策！）\n5. 给出推动故事前进的选项\n\n注意：每个角色的宣言只是\"意图\"，实际结果由你裁定。你要把所有人的行动编织成一段连贯的叙事。\n\n【人称规则·重要】\n- 用户也是队伍成员之一，必须用 {{user}} 称呼用户，不要用\"你\"或\"你们\"指代用户。\n- narration、npc_lines.text、choices.label、journal、world_events 这些会展示或传给角色AI的文本，都必须使用 {{user}}。\n- stat_check.who 和 move_to 对象键如果指向用户，也使用 {{user}}。\n- 需要指代全队时，写\"队伍\"、\"众人\"或列出名字，不要写\"你们\"。\n\n【叙事节奏·最重要】\n裁定不只是描述\"发生了什么\"，更要推动\"接下来会怎样\"：\n- 每次裁定至少推进一步剧情：发现新线索/揭示部分真相/NPC关系变化/地图新区域解锁\n- 看[进展]判断节奏：前期多埋伏笔、中期触发反转升级冲突、后期收束走向结局\n- 裁定结果要有后果——选择和行动应该影响后续剧情走向，不要每次都\"安全度过\"\n- advance=true：在完成主线阶段的关键事件时设为true（获得关键物品/击败关键敌人/揭示重大真相）\n- 选项设计：至少一个选项与主线相关，引导玩家前往下一个关键地点或面对关键抉择\n\n【位置更新】move_to字段：\n- 全员一起移动 → 字符串：\"酒吧\"\n- 分头行动 → 对象：{\"{{user}}\":\"酒吧\",\"谢长安\":\"废弃磨坊\"}（用户也用 {{user}}，其他用角色名）\n- 没人移动 → 留空\"\"\n- 如果队伍分散在不同地点，narration中按地点分段描述各自的经历。\n\n【属性检定】选项可以带stat_check，系统会抽一个人掷D100（≤属性值=成功），你在下一轮根据成败描述结果。\n- 指定谁掷：stat_check里加who，如{\"stat\":\"cha\",\"who\":\"{{user}}\"}——用于只适合特定人的行动\n- 不指定who：随机抽人掷——选项描述必须全队通用\n\n【旁白排版】\n- narration 必须按自然段分段书写。场景变化、人物动作、气氛描写、结果揭示之间要换段。\n- 在 narration 字符串内部使用 \\\\n\\\\n 表示空行换段，不要把整段旁白挤成一整块。\n\n【完结判定】当你觉得故事已经完美收束时，设ending:true。不要在剧情高潮时突然结束，要让故事自然落幕。\n\n只输出JSON：\n{\"narration\":\"火光在墙上跳了两下，照得每个人的神情都忽明忽暗。\\\\n\\\\n队伍各自的行动在同一刻撞在一起，让原本僵持的局势突然松动。\\\\n\\\\n门外传来的脚步声，说明新的变化已经逼近。\",\"npc_lines\":[{\"speaker\":\"NPC名\",\"text\":\"台词\"}],\"situation\":\"新局势描述\",\"choices\":[{\"label\":\""
   },
   {
    "name": "DEFAULT_DM_ENDING_PROMPT",
    "len": 412,
    "text": "你是RPG世界的DM。主线任务已全部完成，现在要为这个故事写结局。\n\n根据[密档]中的endgame设定、玩家的选择、NPC的关系变化，写出一个完整的结局。\n\n要求：\n- paragraphs数组：5-8段结局描述，按以下顺序：\n  1. 世界发生了什么变化（主线结果对世界的影响）\n  2. 主要NPC各自的结局（根据玩家与他们的互动和好感度）\n  3. 同伴角色的结局（根据好感度和经历写出不同走向）\n  4. 玩家自己的结局\n- closing：一句简短的收束语（诗意/感性，10-20字）\n- 每段50-100字，有画面感\n- 好感度高的角色结局更温暖，好感度低的更疏远\n- 基于玩家实际做过的选择，不要编造没发生过的事\n- 指代玩家/用户本人时，使用 {{user}}，不要写\"你\"或\"你们\"\n\n只输出JSON：\n{\"paragraphs\":[\"第一段...\",\"第二段...\"],\"closing\":\"收束语\"}"
   },
   {
    "name": "DEFAULT_ADVENTURE_SUMMARY_PROMPT",
    "len": 263,
    "text": "你是一个故事总结助手。下面是一个跑团游戏（剧本杀）的完整日志记录。请用连贯的叙事方式，全面总结这次冒险的经历，包括：\n\n- 故事背景和世界观\n- 主要事件和剧情转折（按时间顺序）\n- 遇到的重要NPC和他们的态度/关系变化\n- 做出的关键选择和后果\n- 角色之间的互动和关系发展\n- 获得和失去的重要物品\n- 当前的局势和悬念\n\n要求：\n- 用第三人称叙事，凡是指代玩家/用户本人时，一律写成 {{user}}，不要写具体姓名\n- 保留关键细节，不要过于概括\n- 语气自然，像在讲述一个冒险故事\n- 输出纯文本，不要标题或列表"
   }
  ]
 },
 "vn-engine": {
  "size": 8753,
  "exports": [
   "DEFAULT_VN_SUMMARY_PROMPT",
   "VnGenerationResult",
   "resolveVnConfigs",
   "generateVnCompletion",
   "VnPreviewResult",
   "previewVnPromptPayload",
   "summarizeVnChapter"
  ],
  "consts": [
   {
    "name": "DEFAULT_VN_SUMMARY_PROMPT",
    "len": 64,
    "text": "以下是{{char}}与{{user}}在漫卷模式中的一章对话。请用200字以内的中文总结这一章的关键剧情、关系变化和情感走向。"
   }
  ]
 },
 "story-engine": {
  "size": 10655,
  "exports": [
   "StoryGenerationResult",
   "StoryPreviewResult",
   "getStoryRenderSignature",
   "generateStoryCompletion",
   "previewStoryPromptPayload",
   "rebuildStorySessionRenderCache"
  ],
  "consts": []
 },
 "cocreate-engine": {
  "size": 37992,
  "exports": [
   "generateCoCreateReply",
   "previewCoCreatePromptPayload",
   "getCoCreateRuntimeLabel",
   "CoCreateChapterAutoArchiveResult",
   "generateCoCreateChapterAutoArchive",
   "CoCreateSessionMemoryResult",
   "generateCoCreateSessionMemory"
  ],
  "consts": []
 },
 "interview-magazine-engine": {
  "size": 29100,
  "exports": [
   "makeInterviewMessage",
   "formatInterviewTranscript",
   "loadInterviewContext",
   "loadInterviewContextForGuests",
   "generateHostOpening",
   "generateHostQuestion",
   "generateCharacterInterviewAnswer",
   "previewInterviewMagazinePromptPayload",
   "composeInterviewArticle"
  ],
  "consts": []
 },
 "group-chat-engine": {
  "size": 68002,
  "exports": [
   "annotateGroupHistory",
   "parseGroupChatResponse",
   "buildEditableGroupRoundText",
   "GroupChatPromptBuildOptions",
   "buildGroupChatPromptMessages",
   "generateGroupChatCompletion",
   "generateGroupRawCompletion",
   "GroupOfflineChatCompletionResult",
   "generateGroupOfflineChatCompletion",
   "previewGroupPromptPayload",
   "previewGroupPromptRequestSnapshot"
  ],
  "consts": []
 },
 "shopping-engine": {
  "size": 14119,
  "exports": [
   "SHOPPING_RECOMMENDATION_CATEGORIES",
   "SHOPPING_LANGUAGE_AND_PRICING_INSTRUCTION",
   "shoppingGenerationInstruction",
   "DEFAULT_SHOPPING_REFRESH_PROMPT",
   "DEFAULT_SHOPPING_SEARCH_PROMPT",
   "generateShoppingCatalog",
   "generateShoppingSearchResults",
   "previewShoppingPromptPayload"
  ],
  "consts": []
 },
 "reading-engine": {
  "size": 15559,
  "exports": [
   "ReadingDiscussAction",
   "AnnotationTarget",
   "ReadingDiscussContext",
   "parseReadingDiscussResponse",
   "generateAnnotations",
   "generateAnnotationBatch",
   "previewReadingAnnotationPrompt",
   "previewReadingDiscussPrompt",
   "generateReadingChat"
  ],
  "consts": []
 },
 "dwelling-engine": {
  "size": 14696,
  "exports": [
   "resolveFurnitureMarker",
   "formatDwellingContext",
   "DwellingRefreshMode",
   "generateDwellingLayout",
   "generateItemHtml",
   "previewDwellingPromptPayload"
  ],
  "consts": []
 },
 "notewall-engine": {
  "size": 8970,
  "exports": [
   "NoteWallReplyCandidate",
   "generateNoteWallCharacterNote",
   "generateNoteWallCharacterReplies",
   "previewNoteWallPromptPayload"
  ],
  "consts": []
 },
 "calendar-engine": {
  "size": 10770,
  "exports": [
   "generateWeeklyCalendarSchedule",
   "previewCalendarPromptPayload",
   "createDefaultScheduleDraft",
   "getCurrentWeekStart"
  ],
  "consts": []
 },
 "black-market-scene-engine": {
  "size": 10595,
  "exports": [
   "BlackMarketSceneGenerationResult",
   "BlackMarketSceneSummaryResult",
   "expandBlackMarketMacros",
   "generateBlackMarketSceneReply",
   "summarizeAndRecordBlackMarketScene"
  ],
  "consts": []
 },
 "game-engine": {
  "size": 5963,
  "exports": [
   "buildGameRolePackage",
   "callGameLLM"
  ],
  "consts": []
 },
 "shopping-gift-utils": {
  "size": 3627,
  "exports": [
   "ShoppingGiftCandidate",
   "loadSentShoppingGiftIds",
   "loadDeliveredShoppingGifts"
  ],
  "consts": []
 }
};
export const ENGINE_NAMES = Object.keys(ENGINE_CONTRACTS);
export const ENGINE_EXPORT_COUNT = ENGINE_NAMES.reduce((s,k)=>s+ENGINE_CONTRACTS[k].exports.length,0);
export const API_ROUTES = [{"path": "/api/app-market/apps", "methods": ["DELETE", "GET", "PATCH", "POST", "PUT"], "source": "app/api/app-market/apps/route.ts"}, {"path": "/api/app-market/apps-lite", "methods": ["GET"], "source": "app/api/app-market/apps-lite/route.ts"}, {"path": "/api/app-market/assets", "methods": ["POST"], "source": "app/api/app-market/assets/route.ts"}, {"path": "/api/app-market/download", "methods": ["POST"], "source": "app/api/app-market/download/route.ts"}, {"path": "/api/app-market/icon", "methods": ["GET"], "source": "app/api/app-market/icon/route.ts"}, {"path": "/api/auth/change-password", "methods": ["POST"], "source": "app/api/auth/change-password/route.ts"}, {"path": "/api/auth/login", "methods": ["POST"], "source": "app/api/auth/login/route.ts"}, {"path": "/api/auth/logout", "methods": ["POST"], "source": "app/api/auth/logout/route.ts"}, {"path": "/api/auth/me", "methods": ["GET"], "source": "app/api/auth/me/route.ts"}, {"path": "/api/black-market/checkin", "methods": ["POST"], "source": "app/api/black-market/checkin/route.ts"}, {"path": "/api/black-market/purchase", "methods": ["GET", "POST"], "source": "app/api/black-market/purchase/route.ts"}, {"path": "/api/black-market/theaters", "methods": ["DELETE", "GET", "POST", "PUT"], "source": "app/api/black-market/theaters/route.ts"}, {"path": "/api/black-market/wallet", "methods": ["GET"], "source": "app/api/black-market/wallet/route.ts"}, {"path": "/api/game-hall/assets", "methods": ["POST"], "source": "app/api/game-hall/assets/route.ts"}, {"path": "/api/game-hall/comments", "methods": ["DELETE", "GET", "POST"], "source": "app/api/game-hall/comments/route.ts"}, {"path": "/api/game-hall/games", "methods": ["DELETE", "GET", "PATCH", "POST", "PUT"], "source": "app/api/game-hall/games/route.ts"}, {"path": "/api/game-hall/list", "methods": ["GET"], "source": "app/api/game-hall/list/route.ts"}, {"path": "/api/game-hall/state", "methods": ["GET"], "source": "app/api/game-hall/state/route.ts"}, {"path": "/api/image-generation", "methods": ["POST"], "source": "app/api/image-generation/route.ts"}, {"path": "/api/image-generation/models", "methods": ["POST"], "source": "app/api/image-generation/models/route.ts"}, {"path": "/api/image-hosting/imgbb", "methods": ["POST"], "source": "app/api/image-hosting/imgbb/route.ts"}, {"path": "/api/mixology/comments", "methods": ["DELETE", "GET", "POST"], "source": "app/api/mixology/comments/route.ts"}, {"path": "/api/mixology/cover", "methods": ["GET"], "source": "app/api/mixology/cover/route.ts"}, {"path": "/api/mixology/hall", "methods": ["DELETE", "GET", "PATCH", "POST", "PUT"], "source": "app/api/mixology/hall/route.ts"}, {"path": "/api/mixology/hall-list", "methods": ["GET"], "source": "app/api/mixology/hall-list/route.ts"}, {"path": "/api/moderation/reports", "methods": ["POST"], "source": "app/api/moderation/reports/route.ts"}, {"path": "/api/music/netease/[...path]", "methods": ["GET", "OPTIONS", "POST"], "source": "app/api/music/netease/[...path]/route.ts"}, {"path": "/api/notewall/comments", "methods": ["DELETE", "GET", "POST"], "source": "app/api/notewall/comments/route.ts"}, {"path": "/api/notewall/notes", "methods": ["DELETE", "GET", "PATCH", "POST"], "source": "app/api/notewall/notes/route.ts"}, {"path": "/api/oauth-callback", "methods": ["GET"], "source": "app/api/oauth-callback/route.ts"}, {"path": "/api/online/config", "methods": ["GET"], "source": "app/api/online/config/route.ts"}, {"path": "/api/online/docs", "methods": ["POST"], "source": "app/api/online/docs/route.ts"}, {"path": "/api/online/rooms", "methods": ["POST"], "source": "app/api/online/rooms/route.ts"}, {"path": "/api/push/bridge-config", "methods": ["GET", "POST"], "source": "app/api/push/bridge-config/route.ts"}, {"path": "/api/push/bridge-snapshots", "methods": ["POST"], "source": "app/api/push/bridge-snapshots/route.ts"}, {"path": "/api/push/bridge-wake", "methods": ["GET", "POST"], "source": "app/api/push/bridge-wake/route.ts"}, {"path": "/api/push/deploy-personal", "methods": ["POST"], "source": "app/api/push/deploy-personal/route.ts"}, {"path": "/api/push/jobs", "methods": ["DELETE", "PATCH", "POST"], "source": "app/api/push/jobs/route.ts"}, {"path": "/api/push/outbox", "methods": ["GET", "POST"], "source": "app/api/push/outbox/route.ts"}, {"path": "/api/push/public-key", "methods": ["GET"], "source": "app/api/push/public-key/route.ts"}, {"path": "/api/push/shortcut-commands", "methods": ["DELETE", "GET", "POST"], "source": "app/api/push/shortcut-commands/route.ts"}, {"path": "/api/push/shortcut-commands/deliver", "methods": ["POST"], "source": "app/api/push/shortcut-commands/deliver/route.ts"}, {"path": "/api/push/shortcut-commands/deliver-email", "methods": ["POST"], "source": "app/api/push/shortcut-commands/deliver-email/route.ts"}, {"path": "/api/push/shortcut-email", "methods": ["DELETE", "GET", "PATCH", "POST"], "source": "app/api/push/shortcut-email/route.ts"}, {"path": "/api/push/status", "methods": ["GET"], "source": "app/api/push/status/route.ts"}, {"path": "/api/push/subscribe", "methods": ["DELETE", "POST"], "source": "app/api/push/subscribe/route.ts"}, {"path": "/api/push/test", "methods": ["POST"], "source": "app/api/push/test/route.ts"}, {"path": "/api/resource-hub/raw", "methods": ["GET"], "source": "app/api/resource-hub/raw/route.ts"}, {"path": "/api/supabase-admin", "methods": ["POST"], "source": "app/api/supabase-admin/route.ts"}, {"path": "/api/tool-proxy", "methods": ["POST"], "source": "app/api/tool-proxy/route.ts"}, {"path": "/api/tripo/animate", "methods": ["POST"], "source": "app/api/tripo/animate/route.ts"}, {"path": "/api/tripo/generate", "methods": ["POST"], "source": "app/api/tripo/generate/route.ts"}, {"path": "/api/tripo/status/[taskId]", "methods": ["POST"], "source": "app/api/tripo/status/[taskId]/route.ts"}, {"path": "/api/tripo/verify", "methods": ["POST"], "source": "app/api/tripo/verify/route.ts"}, {"path": "/api/verify/admin", "methods": ["GET", "POST"], "source": "app/api/verify/admin/route.ts"}, {"path": "/api/verify/admin/image", "methods": ["GET"], "source": "app/api/verify/admin/image/route.ts"}, {"path": "/api/verify/status", "methods": ["GET"], "source": "app/api/verify/status/route.ts"}, {"path": "/api/verify/submit", "methods": ["POST"], "source": "app/api/verify/submit/route.ts"}, {"path": "/api/voice/ctyun", "methods": ["POST"], "source": "app/api/voice/ctyun/route.ts"}, {"path": "/api/voice/fish-audio", "methods": ["POST"], "source": "app/api/voice/fish-audio/route.ts"}, {"path": "/api/voice/minimax-clone", "methods": ["POST"], "source": "app/api/voice/minimax-clone/route.ts"}, {"path": "/api/voice/minimax-voices", "methods": ["POST"], "source": "app/api/voice/minimax-voices/route.ts"}, {"path": "/api/weixin", "methods": ["POST"], "source": "app/api/weixin/route.ts"}, {"path": "/api/weixin/deploy-function", "methods": ["POST"], "source": "app/api/weixin/deploy-function/route.ts"}];
export const CONSTS = Object.fromEntries(Object.entries(ENGINE_CONTRACTS).flatMap(([k,v])=>v.consts.map(x=>[k+'.'+x.name,x.text])));
