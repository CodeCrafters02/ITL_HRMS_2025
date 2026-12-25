import 'package:flutter/material.dart' show DateUtils;
import 'package:intl/intl.dart';

/// Text for people: "work_from_home" and "PENDING" become "Work from home" and "Pending".
String sentence(String? value) {
  final s = (value ?? '').replaceAll('_', ' ').trim();
  if (s.isEmpty) return '';
  final body = s == s.toUpperCase() && s.length > 4 ? s.toLowerCase() : s;
  return body[0].toUpperCase() + body.substring(1);
}

/// The first letters of a name, or "?" when there is none.
String initialsOf(String? name) {
  final parts = (name ?? '').trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
  if (parts.isEmpty) return '?';
  return (parts.first[0] + (parts.length > 1 ? parts.last[0] : '')).toUpperCase();
}

DateTime? toDate(Object? v) => v is DateTime ? v : DateTime.tryParse('${v ?? ''}')?.toLocal();

/// "4 Nov 2026"; the text itself when it is not a date.
String sayDate(Object? v) {
  final d = toDate(v);
  return d == null ? '${v ?? ''}' : DateFormat('d MMM yyyy').format(d);
}

/// "4 Nov 2026", "4 to 6 Nov 2026" or "30 Dec 2026 to 2 Jan 2027".
String sayRange(Object? from, Object? to) {
  final a = toDate(from), b = toDate(to);
  if (a == null || b == null || DateUtils.isSameDay(a, b)) return sayDate(from);
  final start = a.year != b.year ? 'd MMM yyyy' : (a.month != b.month ? 'd MMM' : 'd');
  return '${DateFormat(start).format(a)} to ${sayDate(b)}';
}

/// Automatic messages, made easier to read: no emoji, "15 Dec 2026" for 2026-12-15 and "low priority" for LOW priority.
String tidyMessage(String? v) => (v ?? '')
    .replaceAll(RegExp(r'[\u{2600}-\u{27BF}\u{1F000}-\u{1FAFF}\u{FE0F}\u{200D}]', unicode: true), '')
    .replaceAllMapped(RegExp(r'\b\d{4}-\d{2}-\d{2}\b'), (m) => sayDate(m[0]))
    .replaceAllMapped(RegExp(r'\b(LOW|MEDIUM|HIGH|URGENT)(?= priority)'), (m) => m[0]!.toLowerCase())
    .replaceAll(RegExp(r' {2,}'), ' ')
    .trim();
