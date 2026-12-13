# Git Change Evidence

## Baseline

HEAD tại thời điểm bắt đầu phase là `db18b8b`.

Repository đã ở trạng thái dirty trước research. Baseline có nhiều file modified/deleted/untracked trong `apps`, `backend`, `docs/srs`, package files và migration 036-039. Thư mục `docs/financial_management/research_v2/` chưa tồn tại tại baseline.

## Thao tác của research phase

Mọi file write/apply patch của phase này chỉ nhắm vào đường dẫn dưới đây.

`docs/financial_management/research_v2/`

Không command nào trong phase này sửa application source, migration, API, database data hoặc thực hiện money transaction.

## Final verification procedure

Final verification phải kiểm tra các lệnh sau.

```powershell
git rev-parse --short HEAD
git status --short -- docs/financial_management/research_v2
git status --short
```

Kỳ vọng HEAD vẫn là `db18b8b`. Research directory xuất hiện là untracked/new docs. Các status ngoài research directory là thay đổi đã tồn tại ở baseline, không do patch của phase này tạo.

## Kết quả final verification

Kết quả kiểm tra cuối phase:

```text
HEAD=db18b8b
RESEARCH_STATUS=?? docs/financial_management/research_v2/
FILES=37
REQUIRED_MISSING=0
PLACEHOLDERS=0
```

Tại thời điểm final verification, repository vẫn có 167 status entries ngoài research directory. Đây là working tree đã dirty từ baseline. Trong toàn bộ phase này, các lệnh ghi file của AIRREST-FINANCE-RESEARCH-001 chỉ nhắm vào `docs/financial_management/research_v2/`.

## Scope conclusion

Theo log thao tác của phase, **không có source code nào được thay đổi bởi AIRREST-FINANCE-RESEARCH-001**. Chỉ tài liệu nghiên cứu trong output directory được tạo hoặc sửa.

