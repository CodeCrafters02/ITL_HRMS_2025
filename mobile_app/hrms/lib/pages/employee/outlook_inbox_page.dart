import 'package:flutter/material.dart';
import '../../utils/safe_state.dart';

import '../../services/outlook_service.dart';
import '../../widgets/app_header.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/page_states.dart';
import '../../widgets/stitch_background.dart';
import 'widgets/outlook_mail_widgets.dart';

class OutlookInboxPage extends StatefulWidget {
  const OutlookInboxPage({super.key});

  @override
  State<OutlookInboxPage> createState() => _OutlookInboxPageState();
}

class _OutlookInboxPageState extends State<OutlookInboxPage> with SafeState {
  @override
  void initState() {
    super.initState();
    OutlookService.refresh(force: true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: StitchBackground(
          showParticles: false,
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Column(
                children: [
                  AppHeader(
                    title: 'Inbox',
                    showBackButton: true,
                    actions: [RoundIconButton(icon: Icons.open_in_new_rounded, tooltip: 'Open in Outlook', onTap: () => openOutlookLink(OutlookService.inbox.value?.inboxUrl ?? 'https://outlook.office.com/mail/inbox'))],
                  ),
                  const SizedBox(height: 12),
                  Expanded(
                    child: ListenableBuilder(
                      listenable: Listenable.merge([OutlookService.inbox, OutlookService.error]),
                      builder: (context, _) {
                        final inbox = OutlookService.inbox.value, failed = OutlookService.error.value != null;
                        if (inbox == null && !failed) return const PageSkeleton();
                        return RefreshIndicator(
                          onRefresh: () => OutlookService.refresh(force: true),
                          child: ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.only(bottom: 24),
                            children: [
                              if (inbox == null)
                                EmptyState.error(title: 'Could not load your mail', message: 'Check your connection and try again.', onAction: () => OutlookService.refresh(force: true))
                              else if (!inbox.connected)
                                const EmptyState(icon: Icons.mail_lock_outlined, title: 'Outlook is not connected', message: 'Sign out and sign in again with Microsoft to see your mail here.')
                              else if (inbox.messages.isEmpty)
                                const EmptyState(icon: Icons.mark_email_read_outlined, title: 'No mail', message: 'New messages show up here.')
                              else
                                GlassCard(
                                  padding: const EdgeInsets.symmetric(vertical: 4),
                                  child: Column(
                                    children: [
                                      for (final (i, m) in inbox.messages.indexed) ...[if (i > 0) const Divider(height: 1), OutlookMailTile(message: m)],
                                    ],
                                  ),
                                ),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
}
