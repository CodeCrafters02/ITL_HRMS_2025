import 'dart:async';

import 'package:flutter/material.dart';

import '../../../models/chat_user_model.dart';
import '../../../providers/chat_scope.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../utils/safe_state.dart';
import '../../../utils/text.dart';
import '../../../widgets/office_map.dart' show plainError;
import '../../../widgets/optimized_image.dart';
import '../../../widgets/page_states.dart';
import '../../../widgets/sheet_shell.dart';

/// Finds colleagues for a new chat, a new group, or a group that needs more people.
class ChatPeopleSheet extends StatefulWidget {
  const ChatPeopleSheet.chat({super.key}) : group = false, addTo = null, already = const {};
  const ChatPeopleSheet.newGroup({super.key}) : group = true, addTo = null, already = const {};
  const ChatPeopleSheet.addTo(int this.addTo, this.already, {super.key}) : group = true;

  final bool group;
  final int? addTo;
  final Set<int> already;

  static Future<void> show(BuildContext context, ChatPeopleSheet sheet) async {
    final id = await showModalBottomSheet<int>(context: context, isScrollControlled: true, backgroundColor: Colors.transparent, builder: (_) => sheet);
    if (id != null && context.mounted) Navigator.pushNamed(context, '/employee/chat/thread', arguments: {'conversationId': id});
  }

  @override
  State<ChatPeopleSheet> createState() => _ChatPeopleSheetState();
}

class _ChatPeopleSheetState extends State<ChatPeopleSheet> with SafeState {
  final _name = TextEditingController(), _search = TextEditingController();
  final _chosen = <int>{};
  Timer? _wait;
  List<ChatUser> _found = const [];
  bool _loading = true, _failed = false, _busy = false;
  int _asked = 0;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _find());
  }

  @override
  void dispose() {
    _wait?.cancel();
    _name.dispose();
    _search.dispose();
    super.dispose();
  }

  Future<void> _find() async {
    if (!mounted) return;
    final ask = ++_asked;
    setState(() {
      _loading = _found.isEmpty;
      _failed = false;
    });
    List<ChatUser>? found;
    try {
      found = await ChatScope.of(context).searchUsers(_search.text.trim());
    } catch (_) {}
    // Only the answer to the latest search counts.
    if (ask != _asked) return;
    setState(() {
      _loading = false;
      _failed = found == null;
      _found = (found ?? const []).where((u) => !widget.already.contains(u.id)).toList();
    });
  }

  Future<void> _finish([ChatUser? person]) async {
    if (_busy) return;
    if (widget.group && widget.addTo == null && _name.text.trim().isEmpty) return setState(() => _error = 'Give the group a name.');
    if (widget.group && _chosen.isEmpty) return setState(() => _error = 'Choose at least one person.');
    final chat = ChatScope.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      int? open;
      if (person != null) {
        open = (await chat.startDm(person.id)).id;
      } else if (widget.addTo case final id?) {
        await chat.addMembers(id, _chosen.toList());
      } else {
        open = (await chat.createGroup(name: _name.text.trim(), memberIds: _chosen.toList())).id;
      }
      if (mounted) Navigator.pop(context, open);
    } catch (e) {
      setState(() {
        _busy = false;
        _error = plainError(e, 'That did not work. Check your connection and try again.');
      });
    }
  }

  @override
  Widget build(BuildContext context) => SheetShell(
        title: !widget.group ? 'New chat' : (widget.addTo == null ? 'New group' : 'Add people'),
        error: _error,
        action: widget.group ? BusyButton(label: '${widget.addTo == null ? 'Create group' : 'Add'}${_chosen.isEmpty ? '' : ' (${_chosen.length})'}', busy: _busy, onPressed: _finish) : null,
        children: [
          if (widget.group && widget.addTo == null) ...[
            TextField(controller: _name, maxLength: 80, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'Group name', counterText: '')),
            const SizedBox(height: 12),
          ],
          TextField(
            controller: _search,
            decoration: const InputDecoration(labelText: 'Find a colleague', prefixIcon: Icon(Icons.search_rounded)),
            onChanged: (_) {
              _wait?.cancel();
              _wait = Timer(const Duration(milliseconds: 300), _find);
            },
          ),
          const SizedBox(height: 8),
          SizedBox(
            height: (MediaQuery.sizeOf(context).height * 0.42).clamp(200, 420),
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _failed
                ? Center(child: SingleChildScrollView(child: EmptyState.error(title: 'Could not load colleagues', message: 'Check your connection and try again.', onAction: _find)))
                : _found.isEmpty
                ? const Center(child: Text('No one found'))
                : ListView.builder(itemCount: _found.length, itemBuilder: (_, i) => _person(_found[i])),
          ),
        ],
      );

  Widget _person(ChatUser u) {
    final on = _chosen.contains(u.id);
    return ListTile(
      contentPadding: EdgeInsets.zero,
      enabled: !_busy,
      selected: on,
      leading: OptimizedAvatar(initials: initialsOf(u.displayName), backgroundColor: AppStitchTheme.brandTint, foregroundColor: AppStitchTheme.primary),
      title: Text(u.displayName, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(u.email, maxLines: 1, overflow: TextOverflow.ellipsis),
      trailing: widget.group ? Icon(on ? Icons.check_circle_rounded : Icons.circle_outlined, color: on ? AppStitchTheme.primary : AppStitchTheme.lightOnSurfaceVariant) : const Icon(Icons.chevron_right_rounded),
      onTap: () => widget.group
          ? setState(() {
              if (!_chosen.remove(u.id)) _chosen.add(u.id);
              _error = null;
            })
          : _finish(u),
    );
  }
}
