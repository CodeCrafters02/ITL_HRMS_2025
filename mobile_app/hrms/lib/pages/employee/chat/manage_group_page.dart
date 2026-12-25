import 'package:flutter/material.dart';

import '../../../models/chat_conversation_model.dart';
import '../../../providers/chat_scope.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../utils/safe_state.dart';
import '../../../utils/text.dart';
import '../../../widgets/app_header.dart';
import '../../../widgets/glass_card.dart';
import '../../../widgets/office_map.dart' show plainError;
import '../../../widgets/optimized_image.dart';
import '../../../widgets/page_states.dart';
import '../../../widgets/stitch_background.dart';
import 'chat_people_sheet.dart';

const _roles = {'admin': 'Can manage the group', 'member': 'Can write messages', 'viewer': 'Can only read'};

class ManageGroupPage extends StatefulWidget {
  const ManageGroupPage({super.key, required this.conversationId});
  final int conversationId;

  @override
  State<ManageGroupPage> createState() => _ManageGroupPageState();
}

class _ManageGroupPageState extends State<ManageGroupPage> with SafeState {
  bool _busy = false;

  Future<void> _change(ChatConversationMember m, String what) async {
    final chat = ChatScope.of(context);
    if (what == 'remove') {
      final sure = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text('Remove ${m.user.displayName}?'),
          content: const Text('They will no longer see this group or its messages.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
            FilledButton(style: FilledButton.styleFrom(backgroundColor: AppStitchTheme.danger), onPressed: () => Navigator.pop(c, true), child: const Text('Remove')),
          ],
        ),
      );
      if (sure != true) return;
    }
    setState(() => _busy = true);
    try {
      what == 'remove' ? await chat.removeMember(widget.conversationId, m.user.id) : await chat.updateMemberRole(widget.conversationId, m.user.id, what);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(plainError(e, 'That did not work. Try again.'))));
    } finally {
      setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final chat = ChatScope.of(context);
    final conv = chat.conversations.where((c) => c.id == widget.conversationId).firstOrNull;
    final members = conv?.members ?? const <ChatConversationMember>[];
    final me = chat.myPlaceIn(conv);
    return Scaffold(
      body: StitchBackground(
        showParticles: false,
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Column(
              children: [
                AppHeader(
                  title: conv?.name ?? 'Group',
                  subtitle: '${members.length} ${members.length == 1 ? 'person' : 'people'}',
                  showBackButton: true,
                  actions: [
                    if (me?.canAddMembers == true)
                      RoundIconButton(icon: Icons.person_add_alt_rounded, tooltip: 'Add people', onTap: () => ChatPeopleSheet.show(context, ChatPeopleSheet.addTo(widget.conversationId, {for (final m in members) m.user.id}))),
                  ],
                ),
                const SizedBox(height: 12),
                Expanded(
                  child: conv == null
                      ? Center(child: EmptyState.error(title: 'Could not load this group', message: 'Check your connection and try again.', onAction: chat.refreshConversations))
                      : RefreshIndicator(
                          onRefresh: chat.refreshConversations,
                          child: ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.only(bottom: 24),
                            children: [
                              GlassCard(
                                padding: const EdgeInsets.fromLTRB(16, 6, 6, 6),
                                child: Column(children: [for (final m in members) _person(m, me)]),
                              ),
                            ],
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

  Widget _person(ChatConversationMember m, ChatConversationMember? me) {
    final self = m.id == me?.id;
    final roles = me?.canRevokeRoles == true, remove = me?.canRemoveMembers == true;
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: OptimizedAvatar(initials: initialsOf(m.user.displayName), backgroundColor: AppStitchTheme.brandTint, foregroundColor: AppStitchTheme.primary),
      title: Text(self ? '${m.user.displayName} (you)' : m.user.displayName, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(_roles[m.role == 'owner' ? 'admin' : m.role] ?? sentence(m.role)),
      trailing: self || !(roles || remove)
          ? null
          : PopupMenuButton<String>(
              enabled: !_busy,
              tooltip: 'Change ${m.user.displayName}',
              onSelected: (v) => _change(m, v),
              itemBuilder: (_) => [
                if (roles)
                  for (final e in _roles.entries)
                    if (e.key != m.role) PopupMenuItem(value: e.key, child: Text(e.value)),
                if (remove) const PopupMenuItem(value: 'remove', child: Text('Remove from group', style: TextStyle(color: AppStitchTheme.danger))),
              ],
            ),
    );
  }
}
