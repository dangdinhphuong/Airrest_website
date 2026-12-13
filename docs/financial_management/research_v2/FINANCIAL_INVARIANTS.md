# Financial Invariants

Các invariant này là acceptance rule kỹ thuật bắt buộc.

1. Mọi posted journal cân bằng debit và credit theo currency.
2. `subsidy_used <= eligible_room_amount`.
3. `subsidy_used <= policy_award_snapshot`.
4. Budget available không âm.
5. Một entitlement consume key không có hai consumption active.
6. Recognized obligation không tạo hai lần cho cùng event key.
7. Tổng funding allocation không vượt confirmed funding còn lại.
8. Tổng payout reserved + successful không vượt recognized payable sau valid offsets.
9. Payout `PROCESSING/UNKNOWN` giữ reservation.
10. Refund hold giảm payout eligible trước external payout send.
11. Closed period không nhận mutation trực tiếp.
12. Posted journal không update/delete.
13. Reversal phải reference original journal và đảo đúng line amount/account.
14. Payout instruction giữ beneficiary snapshot bất biến.
15. `PAID/SUCCEEDED` external movement cần external/manual approved evidence.
16. `UNKNOWN` không được retry bằng instruction mới trước status query/resolution.
17. Cash-at-hotel không tăng AIRREST bank balance.
18. Payer funding không giảm receivable trước cash confirmation.
19. Report accounting không lấy trực tiếp operational booking status nếu chưa qua accounting event.
20. Partner scope không được đọc finance row của legal entity khác.

## Property tests đề xuất

Sinh ngẫu nhiên event order, duplicate webhook, concurrent refund/payout, partial funding và restart worker. Sau mỗi sequence, kiểm tra đủ 20 invariant.

