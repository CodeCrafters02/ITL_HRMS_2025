import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../models/chat_conversation_model.dart';
import '../../../providers/chat_provider.dart';
import '../../../providers/chat_scope.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../utils/safe_state.dart';
import '../../../utils/text.dart';
import '../../../widgets/app_header.dart';
import '../../../widgets/glass_card.dart';
import '../../../widgets/optimized_image.dart';
import '../../../widgets/page_states.dart';
import '../../../widgets/stitch_background.dart';
import 'chat_people_sheet.dart';

class ChatConversationsPage extends StatefulWidget {
  const ChatConversationsPage({super.key});

  @override
  State<ChatConversationsPage> createState() => _ChatConversationsPageState();
}

class _ChatConversationsPageState extends State<ChatConversationsPage> with WidgetsBindingObserver, SafeState {
  final _search = TextEditingController();
  ChatProvider? _chat;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _chat = ChatScope.of(context)..initialize();
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _search.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) => _chat?.setForeground(state == AppLifecycleState.resumed);

  void _newChat() => ChatPeopleSheet.show(context, const ChatPeopleSheet.chat());

  @override
  Widget build(BuildContext context) {
    final chat = ChatScope.of(context);
    final all = chat.conversations;
    final q = _search.text.trim().toLowerCase();
    final shown = q.isEmpty ? all : all.where((c) => [chat.titleOf(c), c.lastMessage?.content ?? '', for (final m in c.members) m.user.displayName].any((s) => s.toLowerCase().contains(q))).toList();
    return Scaffold(
      body: StitchBackground(
        showParticles: false,
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Column(
              children: [
                AppHeader(
                  title: 'Chat',
                  showBackButton: true,
                  actions: [
                    RoundIconButton(icon: Icons.group_add_outlined, tooltip: 'New group', onTap: () => ChatPeopleSheet.show(context, const ChatPeopleSheet.newGroup())),
                    const SizedBox(width: 8),
                    RoundIconButton(icon: Icons.edit_square, tooltip: 'New chat', onTap: _newChat),
                  ],
                ),
                const SizedBox(height: 12),
                if (all.isNotEmpty) ...[
                  TextField(controller: _search, onChanged: (_) => setState(() {}), decoration: const InputDecoration(hintText: 'Search people and messages', prefixIcon: Icon(Icons.search_rounded))),
                  const SizedBox(height: 12),
                ],
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: chat.refreshConversations,
                    child: chat.loadingConversations && all.isEmpty
                        ? const PageSkeleton()
                        : ListView.separated(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.only(bottom: 24),
                            itemCount: shown.isEmpty ? 1 : shown.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 10),
                            itemBuilder: (_, i) => shown.isEmpty ? _nothing(chat, q) : _row(chat, shown[i]),
                          ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _nothing(ChatProvider chat, String q) => q.isNotEmpty
      ? const EmptyState(icon: Icons.search_off_rounded, title: 'Nothing found', message: 'Try another name or word.')
      : chat.error != null
      ? EmptyState.error(title: 'Could not load your chats', message: 'Check your connection and try again.', onAction: () => chat.refreshConversations(showLoading: true))
      : EmptyState(icon: Icons.forum_outlined, title: 'No chats yet', message: 'Message a colleague or start a group.', actionLabel: 'New chat', onAction: _newChat);

  Widget _row(ChatProvider chat, ChatConversation c) {
    final t = Theme.of(context).textTheme;
    final title = chat.titleOf(c), last = c.lastMessage, unread = c.unreadCount;
    final muted = AppStitchTheme.lightOnSurfaceVariant;
    return GlassCard(
      padding: const EdgeInsets.all(14),
      onTap: () => Navigator.pushNamed(context, '/employee/chat/thread', arguments: {'conversationId': c.id}),
      child: Row(
        children: [
          CircleAvatar(
            radius: 24,
            backgroundColor: AppStitchTheme.brandTint,
            child: c.isGroup ? const Icon(Icons.groups_rounded, color: AppStitchTheme.primary) : OptimizedAvatar(radius: 24, initials: initialsOf(title), backgroundColor: AppStitchTheme.brandTint, foregroundColor: AppStitchTheme.primary),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleMedium)),
                    if (last != null) Text(_when(last.createdAt), style: t.labelMedium?.copyWith(color: unread > 0 ? AppStitchTheme.primary : muted)),
                  ],
                ),
                const SizedBox(height: 2),
                Row(
                  children: [
                    Expanded(
                      child: Text(last == null ? 'No messages yet' : last.content.replaceAll(RegExp(r'\s+'), ' ').trim(), maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodyMedium?.copyWith(color: unread > 0 ? AppStitchTheme.lightOnSurface : muted, fontWeight: unread > 0 ? FontWeight.w700 : null)),
                    ),
                    if (unread > 0)
                      Container(
                        margin: const EdgeInsets.only(left: 10),
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(color: AppStitchTheme.primary, borderRadius: BorderRadius.circular(99)),
                        child: Text(unread > 99 ? '99+' : '$unread', semanticsLabel: '$unread new', style: const TextStyle(color: Colors.white, fontSize: 12.5, fontWeight: FontWeight.w800)),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  String _when(DateTime d) {
    final now = DateTime.now();
    if (DateUtils.isSameDay(d, now)) return DateFormat('h:mm a').format(d);
    return DateFormat(d.year == now.year ? 'd MMM' : 'd MMM yyyy').format(d);
  }
}
