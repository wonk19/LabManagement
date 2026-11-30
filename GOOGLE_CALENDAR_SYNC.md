# Google Calendar 자동 동기화

작성: 2026-11-30. 대상 계정: wonk19@gmail.com (사용자 지정).
상태: 2026-11-30 배포·사용자 최초 승인·setup 완료. syncCalendar 시간 기반 실행 Completed(19:19:22 KST, 2.102초), Firebase ready·failed=0 확인. 신규/수정 실물 반영은 다음 실제 일정에서 확인한다.

## 실행 원본

- google-calendar-sync.gs → Google Apps Script의 Code.gs.
- appsscript.json → Calendar v3 서비스와 최소 OAuth 범위.
- google-calendar-sync.test.cjs → 모의 검증: node google-calendar-sync.test.cjs.
- index.html → Firebase labManagement/googleSync 상태를 구독. 서버 모드에서는 브라우저 직접 전송을 중지해 중복 방지.
- Google 프로젝트: https://script.google.com/home/projects/1_9KEflH8bWq_pCvD_3-DHMq_RGIttPL_V02NvII5xVKh79Pf7_A4Jjet/edit

## 최초 활성화 순서

1. 검증된 파일을 GitHub에 배포하고 업무캘린더의 기존 탭을 새로고침한다. 오래된 브라우저 직접 전송 코드와 서버를 동시에 실행하지 않는다.
2. Google 프로젝트에서 wonk19@gmail.com으로 setup을 실행하고 최초 권한을 승인한다.
3. setup 완료, syncCalendar 1분 트리거 1개, Firebase googleSync.checkedAt 및 phase=ready를 확인한다.
4. 다음 실제 신규/수정 일정에서 Google 반영을 확인한다. 임의 시험 일정을 실계정에 만들지 않는다.

setup은 기존 일정의 기준 목록을 저장한다. 기존 일정 전체를 소급 전송하지 않으며 이후 새 일정 및 변경을 반영한다. setup 재실행은 기존 목록·트리거를 중복 생성하지 않는다.

## 동작

- Google Apps Script 설치형 트리거가 매분 실행한다. PC/브라우저가 꺼져 있어도 실행되며 권한은 최초 승인한 사용자 계정 기준이다.
- 기존 Google ID가 있으면 수정만 한다. 신규 일정은 대시보드 ID로 만든 고정 Google ID를 사용해 생성 결과 불명확 시 재시도 중복을 방지한다.
- OAuth 토큰은 브라우저/Firebase에 저장하지 않는다. 변경 해시와 Google ID는 Script Properties에 보존한다.
- 대시보드 원본은 읽기만 한다. 상태는 별도 googleSync 노드에 기록해 동시 편집 덮어쓰기를 피한다.
- 회차당 최대 20건, 일정 처리 45초 한도. 나머지는 다음 회차에서 처리한다.
- 브라우저는 마지막 확인이 5분 이상 오래됐거나 오류일 때 Check sync를 표시한다.

## 범위와 복구

- 신규 등록·수정의 단방향 동기화. 기존 미동기화 항목의 일괄 보충은 별도 확인 대상.
- 자동 삭제 전파는 포함하지 않는다. 자동 모드에서는 Google 일정 삭제를 별도로 해야 하며 화면에 안내한다.
- 종료 시각이 없으면 기존 앱과 같은 1시간 기본 길이를 적용한다. 자정 경계는 다음 날짜로 계산한다.
- pauseSync로 중지, setup으로 기존 상태를 유지하며 재개한다.
- 승인 철회·계정 정책·할당량·서비스 장애 시 재승인 또는 점검이 필요할 수 있어 수개월 무중단을 보장하지 않는다.

## 검증 및 승인 대기

모의 검증 통과: 기준 목록, 신규 생성, 무변경 재실행, 기존 ID 수정, 생성 후 네트워크 실패 재시도, API 오류와 복구, 빈 목록 보존, 자정 경계, 잘못된 날짜/시각, 중지, 종일 일정. 페이지 JS 구문 검사와 git diff --check 통과.
2026-11-30 자동 승인 검토가 원격 main 커밋·푸시를 명시적 배포 승인 부재로 거절했다. 해당 명령은 실행되지 않았다. 자동 삭제 전파 추가도 별도로 거절되어 반영하지 않았다.

공식 근거:
- https://developers.google.com/apps-script/guides/triggers/installable
- https://developers.google.com/apps-script/guides/services/authorization
## 2026-11-30 초기화 오류 수정

실제 setup 실행에서 기존 일정의 시작·종료 시각이 같은 항목 때문에 전체 초기화가 실패했다. 기준 목록의 해시는 입력 필드로 계산하고, Google 전송 유효성 검사는 변경된 개별 항목 내부에서 수행하도록 분리했다. 원본 일정은 수정하지 않는다. 기존 예외 일정의 초기화, 오류 일정 뒤 정상 일정의 처리와 오류 수정 후 재시도를 회귀 검증했다. 초기 기준 저장과 매회 상태 조회도 PropertiesService 일괄 호출로 변경했다.
Google Apps Script에 수정본을 적용했고 setup은 19:19:13 KST Execution completed로 확인했다. 최초 권한 승인은 사용자 수행 완료. 시간 트리거 후속 실행 상태는 아래 운영 기록에서 확인한다.
## 2026-12-01 종일·시간 지정 전환 오류 수정

실행 로그에서 id_mx38vsv4_adfbh8의 calendar.events.patch가 Invalid start time으로 반복 실패했다. Google의 기존 종일 일정에 시간 지정 PATCH를 보낼 때 기존 date 필드가 남는 결함이었다. bodyFor는 시간 지정에서 date:null, 종일에서 dateTime:null/timeZone:null을 명시하여 반대 형식을 제거한다. 원본 일정과 Google ID는 유지한다.
중첩 PATCH 병합을 모사하도록 테스트를 강화하고 종일→시간 지정→종일 회귀 시험 및 기존 시험을 통과했다. Apps Script Code.gs에도 적용했다. 08:26:43 KST 실행 completed, Firebase changed=1/failed=0/pending=0/ready, 실제 Google 화면에서 해당 일정 07:25~08:25 표시를 확인했다. 종료 미입력의 기존 1시간 기본값을 유지한다.
근거: https://developers.google.com/workspace/calendar/api/v3/reference/events 및 실제 Apps Script 실행 로그/Google Calendar 화면. 다음 자동 실행 결과는 운영 기록 참조.
