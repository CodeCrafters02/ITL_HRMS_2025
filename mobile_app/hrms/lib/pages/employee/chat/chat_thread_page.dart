import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';

import '../../../models/chat_conversation_model.dart';
import '../../../models/chat_message_model.dart';
import '../../../providers/chat_provider.dart';
import '../../../providers/chat_scope.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../utils/safe_state.dart';
import '../../../utils/text.dart';
import '../../../widgets/app_header.dart';
import '../../../widgets/file_actions.dart';
import '../../../widgets/optimized_image.dart';
import '../../../widgets/page_states.dart';
import '../../../widgets/sheet_shell.dart';
import '../../../widgets/stitch_background.dart';

class ChatThreadPage extends StatefulWidget {
  const ChatThreadPage({super.key, required this.conversationId});
  final int conversationId;

  @override
  State<ChatThreadPage> createState() => _ChatThreadPageState();
}

class _ChatThreadPageState extends State<ChatThreadPage> with WidgetsBindingObserver, SafeState {
  final _text = TextEditingController();
  final _scroll = ScrollController();
  final _focus = FocusNode();
  ChatProvider? _chat;
  File? _file;
  ChatMessage? _replyTo;
  bool _sending = false, _farUp = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scroll.addListener(() {
      final far = _scroll.hasClients && _scroll.offset > 240;
      if (far != _farUp) setState(() => _farUp = far);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _chat = ChatScope.of(context)..openConversation(widget.conversationId);
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _chat?.closeConversation(widget.conversationId);
    _text.dispose();
    _scroll.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) => _chat?.setForeground(state == AppLifecycleState.resumed);

  void _say(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  void _toNewest() {
    if (_scroll.hasClients) _scroll.animateTo(0, duration: const Duration(milliseconds: 260), curve: Curves.easeOutCubic);
  }

  Future<void> _attach() async {
    FocusScope.of(context).unfocus();
    final from = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (c) => SheetShell(
        title: 'Attach',
        children: [
          for (final (key, icon, label) in const [('photo', Icons.photo_outlined, 'Photo'), ('camera', Icons.camera_alt_outlined, 'Take a picture'), ('file', Icons.insert_drive_file_outlined, 'File')])
            ListTile(contentPadding: EdgeInsets.zero, leading: Icon(icon, color: AppStitchTheme.primary), title: Text(label), onTap: () => Navigator.pop(c, key)),
        ],
      ),
    );
    if (from == null) return;
    try {
      // The phone's own pickers ask for any permission they need.
      final path = from == 'file'
          ? (await FilePicker.platform.pickFiles())?.files.single.path
          : (await ImagePicker().pickImage(source: from == 'camera' ? ImageSource.camera : ImageSource.gallery, imageQuality: 85))?.path;
      if (path != null) setState(() => _file = File(path));
    } on PlatformException {
      if (mounted) _say(from == 'camera' ? 'Allow the camera for this app in your phone settings.' : 'Could not open that. Try another file.');
    }
  }

  Future<void> _send() async {
    final chat = _chat;
    final text = _text.text.trim(), file = _file, reply = _replyTo;
    if (chat == null || _sending || text.isEmpty) return;
    var body = text;
    if (reply != null) {
      final quoted = reply.content.trim().isEmpty ? (reply.attachmentName ?? 'Attachment') : reply.content.trim();
      body = '↩ ${reply.sender.displayName}: ${quoted.characters.length > 80 ? '${quoted.characters.take(80)}…' : quoted}\n\n$text';
    }
    if (file == null) {
      chat.sendText(conversationId: widget.conversationId, text: body);
      _text.clear();
      setState(() => _replyTo = null);
      _toNewest();
      return;
    }
    setState(() => _sending = true);
    try {
      await chat.sendAttachment(conversationId: widget.conversationId, text: body, file: file);
      _text.clear();
      setState(() {
        _file = null;
        _replyTo = null;
      });
      _toNewest();
    } catch (_) {
      if (mounted) _say('The file was not sent. Check your connection and try again.');
    } finally {
      setState(() => _sending = false);
    }
  }

  Future<void> _options(ChatMessage m) async {
    final action = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (c) => SheetShell(
        title: 'Message',
        children: [
          ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.reply_rounded, color: AppStitchTheme.primary), title: const Text('Reply'), onTap: () => Navigator.pop(c, 'reply')),
          if (m.content.trim().isNotEmpty)
            ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.copy_rounded, color: AppStitchTheme.primary), title: const Text('Copy text'), onTap: () => Navigator.pop(c, 'copy')),
        ],
      ),
    );
    if (action == 'reply') _reply(m);
    if (action == 'copy') {
      await Clipboard.setData(ClipboardData(text: m.content.trim()));
      if (mounted) _say('Copied');
    }
  }

  void _reply(ChatMessage m) {
    setState(() => _replyTo = m);
    _focus.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    final chat = ChatScope.of(context);
    final ChatConversation? conv = chat.conversations.where((c) => c.id == widget.conversationId).firstOrNull;
    final active = chat.activeConversationId == widget.conversationId;
    final msgs = active ? chat.messages : const <ChatMessage>[];
    final uploading = chat.pendingAttachment?.conversationId == widget.conversationId ? chat.pendingAttachment : null;
    final readOnly = conv?.isGroup == true && chat.myPlaceIn(conv)?.role == 'viewer';

    return Scaffold(
      body: StitchBackground(
        showParticles: false,
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            child: Column(
              children: [
                AppHeader(
                  title: chat.titleOf(conv),
                  subtitle: chat.reconnecting && chat.wsEverConnected ? 'Reconnecting' : (conv?.isGroup == true ? '${conv!.members.length} people' : null),
                  showBackButton: true,
                  actions: [
                    if (conv?.isGroup == true)
                      RoundIconButton(
                        icon: Icons.group_outlined,
                        tooltip: 'People in this group',
                        onTap: () => Navigator.pushNamed(context, '/employee/chat/manage-group', arguments: {'conversationId': widget.conversationId}),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Expanded(child: _list(chat, conv, active, msgs, uploading)),
                const SizedBox(height: 8),
                if (readOnly)
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Text('You can read this group but not write in it.', style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
                  )
                else
                  _composer(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _list(ChatProvider chat, ChatConversation? conv, bool active, List<ChatMessage> msgs, PendingAttachmentMessage? uploading) {
    if (msgs.isEmpty && uploading == null) {
      if (!active || chat.loadingMessages) return const Center(child: CircularProgressIndicator());
      if (chat.error != null) {
        return Center(child: EmptyState.error(title: 'Could not load this chat', message: 'Check your connection and try again.', onAction: () => chat.openConversation(widget.conversationId)));
      }
      return Center(child: SingleChildScrollView(child: EmptyState(icon: Icons.waving_hand_rounded, title: 'Say hello', message: 'Send the first message below.', actionLabel: 'Write a message', onAction: _focus.requestFocus)));
    }
    final extra = uploading == null ? 0 : 1;
    return Stack(
      children: [
        // Built from the newest up, so a chat always opens at its last message.
        ListView.builder(
          controller: _scroll,
          reverse: true,
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          itemCount: msgs.length + extra,
          itemBuilder: (context, i) {
            if (i < extra) return _Uploading(uploading!);
            final at = msgs.length - 1 - (i - extra);
            final m = msgs[at];
            final before = at > 0 ? msgs[at - 1] : null, after = at < msgs.length - 1 ? msgs[at + 1] : null;
            final mine = chat.isMine(m);
            final newDay = before == null || !DateUtils.isSameDay(before.createdAt, m.createdAt);
            final joined = !newDay && _together(before, m);
            final out = chat.outgoing(m.id);
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (newDay) _Day(m.createdAt),
                _Bubble(
                  message: m,
                  mine: mine,
                  name: conv?.isGroup == true && !mine && !joined ? m.sender.displayName : null,
                  joined: joined,
                  showTime: after == null || !DateUtils.isSameDay(after.createdAt, m.createdAt) || !_together(m, after),
                  outgoing: out,
                  onReply: () => _reply(m),
                  onOptions: () => _options(m),
                  onRetry: out == null ? null : () => chat.retry(out),
                  onDiscard: out == null ? null : () => chat.discard(out),
                ),
              ],
            );
          },
        ),
        if (_farUp)
          Positioned(right: 0, bottom: 8, child: RoundIconButton(icon: Icons.keyboard_double_arrow_down_rounded, tooltip: 'Newest messages', onTap: _toNewest)),
      ],
    );
  }

  bool _together(ChatMessage a, ChatMessage b) => a.sender.username == b.sender.username && b.createdAt.difference(a.createdAt).inMinutes.abs() < 2;

  Widget _composer() {
    final t = Theme.of(context).textTheme;
    final muted = t.bodySmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant);
    return Container(
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(26), border: Border.all(color: const Color(0xFFE1EAF5)), boxShadow: AppStitchTheme.cardShadow),
      child: Column(
        children: [
          if (_replyTo case final r?)
            _strip(Icons.reply_rounded, 'Replying to ${r.sender.displayName}', Text(r.content.trim().isEmpty ? (r.attachmentName ?? 'Attachment') : r.content.trim(), maxLines: 1, overflow: TextOverflow.ellipsis, style: muted), 'Cancel reply', () => setState(() => _replyTo = null)),
          if (_file case final f?)
            _strip(Icons.attach_file_rounded, f.path.split(RegExp(r'[/\\]')).last, Text('Write a message to go with this file.', style: muted), 'Remove file', _sending ? null : () => setState(() => _file = null)),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              IconButton(onPressed: _sending ? null : _attach, tooltip: 'Attach a photo or file', icon: const Icon(Icons.add_circle_outline_rounded, color: AppStitchTheme.primary)),
              Expanded(
                child: TextField(
                  controller: _text,
                  focusNode: _focus,
                  enabled: !_sending,
                  minLines: 1,
                  maxLines: 5,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: const InputDecoration(hintText: 'Message', filled: false, border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none, disabledBorder: InputBorder.none, isDense: true, contentPadding: EdgeInsets.symmetric(horizontal: 4, vertical: 13)),
                ),
              ),
              ValueListenableBuilder(
                valueListenable: _text,
                builder: (_, v, _) => IconButton.filled(
                  onPressed: _sending || v.text.trim().isEmpty ? null : _send,
                  tooltip: 'Send',
                  style: IconButton.styleFrom(minimumSize: const Size(46, 46)),
                  icon: _sending ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.5)) : const Icon(Icons.arrow_upward_rounded),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _strip(IconData icon, String title, Widget below, String closeLabel, VoidCallback? onClose) => Container(
        margin: const EdgeInsets.only(bottom: 6),
        padding: const EdgeInsets.only(left: 12),
        decoration: BoxDecoration(color: AppStitchTheme.brandTint, borderRadius: BorderRadius.circular(18)),
        child: Row(
          children: [
            Icon(icon, size: 20, color: AppStitchTheme.primary),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.titleSmall), below],
              ),
            ),
            IconButton(onPressed: onClose, tooltip: closeLabel, icon: const Icon(Icons.close_rounded, size: 20)),
          ],
        ),
      );
}

class _Day extends StatelessWidget {
  const _Day(this.date);
  final DateTime date;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final days = DateUtils.dateOnly(now).difference(DateUtils.dateOnly(date)).inHours / 24;
    final label = days.round() == 0 ? 'Today' : (days.round() == 1 ? 'Yesterday' : sayDate(date));
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Center(child: Text(label, style: Theme.of(context).textTheme.labelMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))),
    );
  }
}

BoxDecoration _bubble(bool mine) => BoxDecoration(
      color: mine ? AppStitchTheme.primary : Colors.white,
      border: mine ? null : Border.all(color: const Color(0xFFE1EAF5)),
      borderRadius: BorderRadius.only(
        topLeft: const Radius.circular(20),
        topRight: const Radius.circular(20),
        bottomLeft: Radius.circular(mine ? 20 : 6),
        bottomRight: Radius.circular(mine ? 6 : 20),
      ),
    );

class _Bubble extends StatelessWidget {
  const _Bubble({required this.message, required this.mine, required this.name, required this.joined, required this.showTime, required this.outgoing, required this.onReply, required this.onOptions, this.onRetry, this.onDiscard});
  final ChatMessage message;
  final bool mine, joined, showTime;
  final String? name;
  final OutgoingText? outgoing;
  final VoidCallback onReply, onOptions;
  final VoidCallback? onRetry, onDiscard;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ink = mine ? Colors.white : AppStitchTheme.lightOnSurface;
    final failed = outgoing?.failed == true;
    final url = message.attachmentUrl ?? '';
    void open() => openFile(context, url, message.attachmentName ?? 'Attachment');
    return Padding(
      padding: EdgeInsets.only(top: joined ? 3 : 10),
      child: Column(
        crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          if (name != null) Padding(padding: const EdgeInsets.only(left: 6, bottom: 4), child: Text(name!, style: t.labelMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))),
          ConstrainedBox(
            constraints: BoxConstraints(maxWidth: (MediaQuery.sizeOf(context).width * 0.76).clamp(0, 460)),
            child: GestureDetector(
              onLongPress: outgoing == null ? onOptions : null,
              onHorizontalDragEnd: outgoing != null ? null : (d) => (d.primaryVelocity ?? 0).abs() > 700 ? onReply() : null,
              child: Container(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                decoration: _bubble(mine),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (url.isNotEmpty && message.isImageAttachment)
                      Semantics(
                        button: true,
                        label: 'Open picture',
                        child: GestureDetector(
                          onTap: open,
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(14),
                            child: AspectRatio(
                              aspectRatio: 4 / 3,
                              child: OptimizedImage(imageUrl: url, memCacheWidth: 900, errorWidget: Container(color: AppStitchTheme.brandTint, alignment: Alignment.center, child: const Icon(Icons.broken_image_outlined, color: AppStitchTheme.lightOnSurfaceVariant))),
                            ),
                          ),
                        ),
                      )
                    else if (url.isNotEmpty)
                      InkWell(
                        onTap: open,
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minHeight: 44),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.insert_drive_file_outlined, size: 20, color: ink),
                              const SizedBox(width: 8),
                              Flexible(child: Text(message.attachmentName ?? 'Attachment', overflow: TextOverflow.ellipsis, style: t.titleSmall?.copyWith(color: ink, decoration: TextDecoration.underline, decorationColor: ink))),
                            ],
                          ),
                        ),
                      ),
                    if (url.isNotEmpty && message.content.trim().isNotEmpty) const SizedBox(height: 8),
                    if (message.content.trim().isNotEmpty) Text(message.content.trim(), style: t.bodyLarge?.copyWith(color: ink, height: 1.35)),
                  ],
                ),
              ),
            ),
          ),
          if (failed)
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text('Not sent', style: t.labelMedium?.copyWith(color: AppStitchTheme.danger)),
                TextButton(onPressed: onRetry, child: const Text('Try again')),
                TextButton(onPressed: onDiscard, child: const Text('Delete')),
              ],
            )
          else if (showTime || outgoing != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(6, 4, 6, 0),
              child: Text(outgoing != null ? 'Sending' : DateFormat('h:mm a').format(message.createdAt), style: t.labelMedium?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant)),
            ),
        ],
      ),
    );
  }
}

class _Uploading extends StatelessWidget {
  const _Uploading(this.pending);
  final PendingAttachmentMessage pending;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 10),
        child: Align(
          alignment: Alignment.centerRight,
          child: Container(
            constraints: BoxConstraints(maxWidth: (MediaQuery.sizeOf(context).width * 0.76).clamp(0, 460)),
            padding: const EdgeInsets.all(14),
            decoration: _bubble(true),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white)),
                const SizedBox(width: 12),
                Flexible(child: Text('Sending ${pending.fileName}', maxLines: 2, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: Colors.white))),
              ],
            ),
          ),
        ),
      );
}
