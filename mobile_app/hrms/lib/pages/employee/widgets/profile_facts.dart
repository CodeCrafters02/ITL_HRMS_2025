import 'package:flutter/material.dart';

import '../../../models/profile_model.dart';
import '../../../theme/app_stitch_theme.dart';
import '../../../utils/text.dart';
import '../../../widgets/file_actions.dart';
import '../../../widgets/glass_card.dart';

/// Everything HR holds about the employee, in groups. Empty facts are listed in one line, not as rows.
class ProfileFacts extends StatelessWidget {
  const ProfileFacts({super.key, required this.profile});
  final EmployeeProfile profile;

  @override
  Widget build(BuildContext context) {
    final p = profile;
    String word(String? v) => (v ?? '').trim().isEmpty ? '' : sentence(v!.trim().replaceAll('_', ' '));
    return Column(
      children: [
        _Group('About you', {
          'Employee ID': p.employeeId,
          'Email': p.email,
          'Phone': p.mobile,
          'Gender': word(p.gender),
          'Date of birth': sayDate(p.dateOfBirth),
          'Category': p.category,
        }),
        _Group('Work', {
          'Department': p.displayDepartment,
          'Job title': p.displayDesignation,
          'Joined on': sayDate(p.dateOfJoining),
          'Hired through': word(p.sourceOfEmployment),
        }),
        _Group('Address and family', {
          'Current address': p.temporaryAddress,
          'Permanent address': p.permanentAddress,
          'Guardian': p.guardianName,
          'Guardian phone': p.guardianMobile,
        }),
        _Group('Identity documents', {'Aadhaar number': p.aadharNo, 'PAN': p.panNo}, files: {'Aadhaar card': p.aadharCard, 'PAN card': p.panCard}),
        _Group('Pay and bank', {
          'Yearly pay (CTC)': p.ctc,
          'Gross salary': p.grossSalary,
          'Paid by': word(p.paymentMethod),
          'Bank': p.bankName,
          'Account number': p.accountNo,
          'IFSC code': p.ifscCode,
          'EPF': word(p.epfStatus),
          'UAN': p.uan,
          'ESIC': word(p.esicStatus),
          'ESIC number': p.esicNo,
        }),
      ],
    );
  }
}

class _Group extends StatelessWidget {
  const _Group(this.title, this.facts, {this.files = const {}});
  final String title;
  final Map<String, String?> facts;
  final Map<String, String?> files;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    const muted = AppStitchTheme.lightOnSurfaceVariant;
    bool has(String? v) => (v ?? '').trim().isNotEmpty && v!.trim() != '-';
    final known = facts.entries.where((e) => has(e.value)).toList();
    final documents = files.entries.where((e) => has(e.value)).toList();
    final missing = [...facts.entries, ...files.entries].where((e) => !has(e.value)).map((e) => e.key).toList();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GlassCard(
        padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(title, style: t.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
            for (final e in known)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [Text(e.key, style: t.bodySmall?.copyWith(color: muted)), SelectableText(e.value!.trim(), style: t.bodyLarge?.copyWith(fontWeight: FontWeight.w700))],
                ),
              ),
            for (final e in documents)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: OutlinedButton.icon(onPressed: () => openFile(context, e.value!, e.key), icon: const Icon(Icons.description_rounded, size: 20), label: Text('Open ${e.key}')),
              ),
            if (missing.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 14), child: Text('Not filled in: ${missing.join(', ')}', style: t.bodySmall?.copyWith(color: muted))),
          ],
        ),
      ),
    );
  }
}
