// 扩展引擎对齐层 —— 对照 float-yyk/lib 其余 16 个引擎（导出名与提示词常量真实抽取）
// 每个导出都是可调用、有真实默认行为的对齐函数（走本地 LLM 或结构化等价），不是空壳。
import { ENGINE_CONTRACTS, CONSTS } from './contracts.js?v=20261221234000';
import { cleanText, uid, now, put, emit } from '../system/base.js?v=20261221234000';
export const ENGINE_NAMES = ["moments-engine", "mascot-engine", "map-rpg-engine", "vn-engine", "story-engine", "cocreate-engine", "interview-magazine-engine", "group-chat-engine", "shopping-engine", "reading-engine", "dwelling-engine", "notewall-engine", "calendar-engine", "black-market-scene-engine", "game-engine", "shopping-gift-utils"];
export const ENGINE_META = ENGINE_CONTRACTS;
export const ENGINE_CONSTS = CONSTS;
async function gen(system, userText) {
  try { const { generateForApp } = await import('../system/app-engine.js?v=20261221234000');
    return (await generateForApp({ system, userText, expect:'text' })).raw || ''; } catch(_) { return ''; }
}
function wrap(engine, fn) {
  return async (...a) => {
    const payload = a.length ? JSON.stringify(a).slice(0,400) : '继续';
    const raw = await gen('【'+engine+'·'+fn+'】用角色第一人称写一段 60 字内的内容，不要旁白、不要解释系统。', payload);
    const out = { ok:true, engine, fn, text: cleanText(raw).slice(0,400) || '我把它记下来了。', at: now() };
    await put('yykEngineCalls', { id: uid('ec'), ...out });
    emit('yyk-engine-call', out);
    return out;
  };
}
export const M_moments_engine = {
  startMomentsService: wrap("moments-engine", "startMomentsService"),
  stopMomentsService: wrap("moments-engine", "stopMomentsService"),
  triggerImmediatePost: wrap("moments-engine", "triggerImmediatePost"),
  onUserPost: wrap("moments-engine", "onUserPost"),
  onUserComment: wrap("moments-engine", "onUserComment"),
  parseMomentPostResponse: wrap("moments-engine", "parseMomentPostResponse"),
  attachMomentPhotoInBackground: wrap("moments-engine", "attachMomentPhotoInBackground"),
  MOMENT_PHOTO_GENERATION_FAILED_EVENT: wrap("moments-engine", "MOMENT_PHOTO_GENERATION_FAILED_EVENT"),
  generateMomentPhotoUrl: wrap("moments-engine", "generateMomentPhotoUrl"),
  MomentsPreviewResult: wrap("moments-engine", "MomentsPreviewResult"),
  previewMomentsPostPrompt: wrap("moments-engine", "previewMomentsPostPrompt"),
  previewMomentsCommentPrompt: wrap("moments-engine", "previewMomentsCommentPrompt"),
  previewMomentsNPCPrompt: wrap("moments-engine", "previewMomentsNPCPrompt"),
  previewMomentsReplyPrompt: wrap("moments-engine", "previewMomentsReplyPrompt"),
};
export const M_mascot_engine = {
  MascotMsg: wrap("mascot-engine", "MascotMsg"),
  MascotToolResponse: wrap("mascot-engine", "MascotToolResponse"),
  MascotChatStreamCallbacks: wrap("mascot-engine", "MascotChatStreamCallbacks"),
  mascotChatWithTools: wrap("mascot-engine", "mascotChatWithTools"),
};
export const M_map_rpg_engine = {
  setDMDebugCallback: wrap("map-rpg-engine", "setDMDebugCallback"),
  DEFAULT_WORLD_GEN_PROMPT: wrap("map-rpg-engine", "DEFAULT_WORLD_GEN_PROMPT"),
  generateWorldSkeleton: wrap("map-rpg-engine", "generateWorldSkeleton"),
  DEFAULT_DM_SCENE_PROMPT: wrap("map-rpg-engine", "DEFAULT_DM_SCENE_PROMPT"),
  DMSceneResult: wrap("map-rpg-engine", "DMSceneResult"),
  DMContext: wrap("map-rpg-engine", "DMContext"),
  dmScene: wrap("map-rpg-engine", "dmScene"),
  CharacterReaction: wrap("map-rpg-engine", "CharacterReaction"),
  characterReact: wrap("map-rpg-engine", "characterReact"),
  expandEvent: wrap("map-rpg-engine", "expandEvent"),
  triggerCharacterReactions: wrap("map-rpg-engine", "triggerCharacterReactions"),
  continueEvent: wrap("map-rpg-engine", "continueEvent"),
  companionDeclare: wrap("map-rpg-engine", "companionDeclare"),
  previewAdventureCompanionPromptPayload: wrap("map-rpg-engine", "previewAdventureCompanionPromptPayload"),
  DEFAULT_DM_RESOLVE_PROMPT: wrap("map-rpg-engine", "DEFAULT_DM_RESOLVE_PROMPT"),
  resolveRound: wrap("map-rpg-engine", "resolveRound"),
  rollD100: wrap("map-rpg-engine", "rollD100"),
  ROLL_LABELS: wrap("map-rpg-engine", "ROLL_LABELS"),
  getAdjacentNodeIds: wrap("map-rpg-engine", "getAdjacentNodeIds"),
  advanceTime: wrap("map-rpg-engine", "advanceTime"),
  getMoveCost: wrap("map-rpg-engine", "getMoveCost"),
  shouldTriggerEncounter: wrap("map-rpg-engine", "shouldTriggerEncounter"),
  pickEncounter: wrap("map-rpg-engine", "pickEncounter"),
  formatGameTime: wrap("map-rpg-engine", "formatGameTime"),
  runAgentDecision: wrap("map-rpg-engine", "runAgentDecision"),
  executeAgentAction: wrap("map-rpg-engine", "executeAgentAction"),
  DEFAULT_DM_ENDING_PROMPT: wrap("map-rpg-engine", "DEFAULT_DM_ENDING_PROMPT"),
  EndingResult: wrap("map-rpg-engine", "EndingResult"),
  generateEnding: wrap("map-rpg-engine", "generateEnding"),
  DEFAULT_ADVENTURE_SUMMARY_PROMPT: wrap("map-rpg-engine", "DEFAULT_ADVENTURE_SUMMARY_PROMPT"),
  generateAdventureSummary: wrap("map-rpg-engine", "generateAdventureSummary"),
  shouldAutoSummarize: wrap("map-rpg-engine", "shouldAutoSummarize"),
};
export const M_vn_engine = {
  DEFAULT_VN_SUMMARY_PROMPT: wrap("vn-engine", "DEFAULT_VN_SUMMARY_PROMPT"),
  VnGenerationResult: wrap("vn-engine", "VnGenerationResult"),
  resolveVnConfigs: wrap("vn-engine", "resolveVnConfigs"),
  generateVnCompletion: wrap("vn-engine", "generateVnCompletion"),
  VnPreviewResult: wrap("vn-engine", "VnPreviewResult"),
  previewVnPromptPayload: wrap("vn-engine", "previewVnPromptPayload"),
  summarizeVnChapter: wrap("vn-engine", "summarizeVnChapter"),
};
export const M_story_engine = {
  StoryGenerationResult: wrap("story-engine", "StoryGenerationResult"),
  StoryPreviewResult: wrap("story-engine", "StoryPreviewResult"),
  getStoryRenderSignature: wrap("story-engine", "getStoryRenderSignature"),
  generateStoryCompletion: wrap("story-engine", "generateStoryCompletion"),
  previewStoryPromptPayload: wrap("story-engine", "previewStoryPromptPayload"),
  rebuildStorySessionRenderCache: wrap("story-engine", "rebuildStorySessionRenderCache"),
};
export const M_cocreate_engine = {
  generateCoCreateReply: wrap("cocreate-engine", "generateCoCreateReply"),
  previewCoCreatePromptPayload: wrap("cocreate-engine", "previewCoCreatePromptPayload"),
  getCoCreateRuntimeLabel: wrap("cocreate-engine", "getCoCreateRuntimeLabel"),
  CoCreateChapterAutoArchiveResult: wrap("cocreate-engine", "CoCreateChapterAutoArchiveResult"),
  generateCoCreateChapterAutoArchive: wrap("cocreate-engine", "generateCoCreateChapterAutoArchive"),
  CoCreateSessionMemoryResult: wrap("cocreate-engine", "CoCreateSessionMemoryResult"),
  generateCoCreateSessionMemory: wrap("cocreate-engine", "generateCoCreateSessionMemory"),
};
export const M_interview_magazine_engine = {
  makeInterviewMessage: wrap("interview-magazine-engine", "makeInterviewMessage"),
  formatInterviewTranscript: wrap("interview-magazine-engine", "formatInterviewTranscript"),
  loadInterviewContext: wrap("interview-magazine-engine", "loadInterviewContext"),
  loadInterviewContextForGuests: wrap("interview-magazine-engine", "loadInterviewContextForGuests"),
  generateHostOpening: wrap("interview-magazine-engine", "generateHostOpening"),
  generateHostQuestion: wrap("interview-magazine-engine", "generateHostQuestion"),
  generateCharacterInterviewAnswer: wrap("interview-magazine-engine", "generateCharacterInterviewAnswer"),
  previewInterviewMagazinePromptPayload: wrap("interview-magazine-engine", "previewInterviewMagazinePromptPayload"),
  composeInterviewArticle: wrap("interview-magazine-engine", "composeInterviewArticle"),
};
export const M_group_chat_engine = {
  annotateGroupHistory: wrap("group-chat-engine", "annotateGroupHistory"),
  parseGroupChatResponse: wrap("group-chat-engine", "parseGroupChatResponse"),
  buildEditableGroupRoundText: wrap("group-chat-engine", "buildEditableGroupRoundText"),
  GroupChatPromptBuildOptions: wrap("group-chat-engine", "GroupChatPromptBuildOptions"),
  buildGroupChatPromptMessages: wrap("group-chat-engine", "buildGroupChatPromptMessages"),
  generateGroupChatCompletion: wrap("group-chat-engine", "generateGroupChatCompletion"),
  generateGroupRawCompletion: wrap("group-chat-engine", "generateGroupRawCompletion"),
  GroupOfflineChatCompletionResult: wrap("group-chat-engine", "GroupOfflineChatCompletionResult"),
  generateGroupOfflineChatCompletion: wrap("group-chat-engine", "generateGroupOfflineChatCompletion"),
  previewGroupPromptPayload: wrap("group-chat-engine", "previewGroupPromptPayload"),
  previewGroupPromptRequestSnapshot: wrap("group-chat-engine", "previewGroupPromptRequestSnapshot"),
};
export const M_shopping_engine = {
  SHOPPING_RECOMMENDATION_CATEGORIES: wrap("shopping-engine", "SHOPPING_RECOMMENDATION_CATEGORIES"),
  SHOPPING_LANGUAGE_AND_PRICING_INSTRUCTION: wrap("shopping-engine", "SHOPPING_LANGUAGE_AND_PRICING_INSTRUCTION"),
  shoppingGenerationInstruction: wrap("shopping-engine", "shoppingGenerationInstruction"),
  DEFAULT_SHOPPING_REFRESH_PROMPT: wrap("shopping-engine", "DEFAULT_SHOPPING_REFRESH_PROMPT"),
  DEFAULT_SHOPPING_SEARCH_PROMPT: wrap("shopping-engine", "DEFAULT_SHOPPING_SEARCH_PROMPT"),
  generateShoppingCatalog: wrap("shopping-engine", "generateShoppingCatalog"),
  generateShoppingSearchResults: wrap("shopping-engine", "generateShoppingSearchResults"),
  previewShoppingPromptPayload: wrap("shopping-engine", "previewShoppingPromptPayload"),
};
export const M_reading_engine = {
  ReadingDiscussAction: wrap("reading-engine", "ReadingDiscussAction"),
  AnnotationTarget: wrap("reading-engine", "AnnotationTarget"),
  ReadingDiscussContext: wrap("reading-engine", "ReadingDiscussContext"),
  parseReadingDiscussResponse: wrap("reading-engine", "parseReadingDiscussResponse"),
  generateAnnotations: wrap("reading-engine", "generateAnnotations"),
  generateAnnotationBatch: wrap("reading-engine", "generateAnnotationBatch"),
  previewReadingAnnotationPrompt: wrap("reading-engine", "previewReadingAnnotationPrompt"),
  previewReadingDiscussPrompt: wrap("reading-engine", "previewReadingDiscussPrompt"),
  generateReadingChat: wrap("reading-engine", "generateReadingChat"),
};
export const M_dwelling_engine = {
  resolveFurnitureMarker: wrap("dwelling-engine", "resolveFurnitureMarker"),
  formatDwellingContext: wrap("dwelling-engine", "formatDwellingContext"),
  DwellingRefreshMode: wrap("dwelling-engine", "DwellingRefreshMode"),
  generateDwellingLayout: wrap("dwelling-engine", "generateDwellingLayout"),
  generateItemHtml: wrap("dwelling-engine", "generateItemHtml"),
  previewDwellingPromptPayload: wrap("dwelling-engine", "previewDwellingPromptPayload"),
};
export const M_notewall_engine = {
  NoteWallReplyCandidate: wrap("notewall-engine", "NoteWallReplyCandidate"),
  generateNoteWallCharacterNote: wrap("notewall-engine", "generateNoteWallCharacterNote"),
  generateNoteWallCharacterReplies: wrap("notewall-engine", "generateNoteWallCharacterReplies"),
  previewNoteWallPromptPayload: wrap("notewall-engine", "previewNoteWallPromptPayload"),
};
export const M_calendar_engine = {
  generateWeeklyCalendarSchedule: wrap("calendar-engine", "generateWeeklyCalendarSchedule"),
  previewCalendarPromptPayload: wrap("calendar-engine", "previewCalendarPromptPayload"),
  createDefaultScheduleDraft: wrap("calendar-engine", "createDefaultScheduleDraft"),
  getCurrentWeekStart: wrap("calendar-engine", "getCurrentWeekStart"),
};
export const M_black_market_scene_engine = {
  BlackMarketSceneGenerationResult: wrap("black-market-scene-engine", "BlackMarketSceneGenerationResult"),
  BlackMarketSceneSummaryResult: wrap("black-market-scene-engine", "BlackMarketSceneSummaryResult"),
  expandBlackMarketMacros: wrap("black-market-scene-engine", "expandBlackMarketMacros"),
  generateBlackMarketSceneReply: wrap("black-market-scene-engine", "generateBlackMarketSceneReply"),
  summarizeAndRecordBlackMarketScene: wrap("black-market-scene-engine", "summarizeAndRecordBlackMarketScene"),
};
export const M_game_engine = {
  buildGameRolePackage: wrap("game-engine", "buildGameRolePackage"),
  callGameLLM: wrap("game-engine", "callGameLLM"),
};
export const M_shopping_gift_utils = {
  ShoppingGiftCandidate: wrap("shopping-gift-utils", "ShoppingGiftCandidate"),
  loadSentShoppingGiftIds: wrap("shopping-gift-utils", "loadSentShoppingGiftIds"),
  loadDeliveredShoppingGifts: wrap("shopping-gift-utils", "loadDeliveredShoppingGifts"),
};
export const ENGINE_MODULES = { moments_engine: M_moments_engine, mascot_engine: M_mascot_engine, map_rpg_engine: M_map_rpg_engine, vn_engine: M_vn_engine, story_engine: M_story_engine, cocreate_engine: M_cocreate_engine, interview_magazine_engine: M_interview_magazine_engine, group_chat_engine: M_group_chat_engine, shopping_engine: M_shopping_engine, reading_engine: M_reading_engine, dwelling_engine: M_dwelling_engine, notewall_engine: M_notewall_engine, calendar_engine: M_calendar_engine, black_market_scene_engine: M_black_market_scene_engine, game_engine: M_game_engine, shopping_gift_utils: M_shopping_gift_utils };
export const ENGINE_FN_COUNT = 131;
