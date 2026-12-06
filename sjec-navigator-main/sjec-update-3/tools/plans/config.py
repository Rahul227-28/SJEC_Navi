# Hand-traced corridors and stairs/lifts, in page points (x right, y down) of each plan sheet.
SET1 = 'admin_ab1_plans.pdf'   # Admin Block + Academic Block I (same position on every sheet)
SET2 = 'ab2_plans.pdf'  # Academic Block II

AB1_CROP = (560, 230, 1250, 990)
ADM_CROP = (30, 180, 600, 690)
AB1_RING = [[(808, 537), (1122, 537)], [(1122, 537), (1122, 722)], [(808, 722), (1122, 722)], [(808, 537), (808, 722)],
            [(808, 537), (808, 500)], [(808, 500), (840, 495)], [(808, 722), (790, 760)], [(790, 760), (790, 800)],
            [(1122, 722), (1122, 760)], [(1122, 760), (1172, 760)], [(1172, 760), (1172, 905)]]
AB1_LINK = [[(808, 500), (790, 495)]]
ADM_LINK = [[(565, 345), (650, 345)], [(650, 345), (790, 495)]]

BUILDINGS = {
  'AB1': {
    'name': 'Academic Block I', 'short': 'AB-I', 'osm': 'bldg-ab1', 'pdf': SET1, 'crop': AB1_CROP, 'fit_page': 2,
    'floors': [
      {'code': 'G', 'label': 'Lower Ground Floor', 'page': 2, 'corr': AB1_RING + AB1_LINK + [[(972, 722), (972, 850)]]},
      {'code': '1', 'label': 'Upper Ground Floor', 'page': 3, 'corr': AB1_RING + AB1_LINK},
      {'code': '2', 'label': 'First Floor', 'page': 4, 'corr': AB1_RING},
      {'code': '3', 'label': 'Second Floor', 'page': 5, 'corr': AB1_RING},
    ],
    'conn': [
      {'id': 'AB1-ST1', 'kind': 'stairs', 'name': 'AB-I stairs (lobby)', 'at': (832, 455), 'door': (835, 495), 'floors': ['G', '1', '2', '3']},
      {'id': 'AB1-ST2', 'kind': 'stairs', 'name': 'AB-I stairs (south)', 'at': (1022, 805), 'door': (1022, 760), 'floors': ['G', '1', '2', '3']},
    ],
    'entrances': [(972, 852)], 'template_floor': 'G',
  },
  'ADMIN': {
    'name': 'Administrative Block', 'short': 'Admin Block', 'osm': 'bldg-admin', 'pdf': SET1, 'crop': ADM_CROP, 'fit_page': 2, 'same_as': 'AB1',
    'floors': [
      {'code': 'G', 'label': 'Lower Ground Floor', 'page': 2, 'corr': [[(395, 335), (395, 645)], [(235, 335), (395, 335)], [(235, 230), (235, 470)], [(395, 335), (565, 345)]] + ADM_LINK},
      {'code': '1', 'label': 'Upper Ground Floor', 'page': 3, 'corr': [[(255, 360), (320, 300)], [(255, 360), (400, 330)], [(255, 360), (330, 470)], [(330, 470), (330, 520)], [(255, 360), (222, 330)],
                                                                      [(255, 360), (200, 470)], [(200, 470), (165, 548)], [(400, 330), (565, 345)]] + ADM_LINK,
       'rooms': [
         {'name': 'Office', 'kind': 'office', 'rect': (66, 220, 128, 124)}, {'name': 'Office (south)', 'kind': 'office', 'rect': (66, 344, 128, 116)},
         {'name': 'Staff Toilet', 'kind': 'toilet', 'rect': (255, 233, 40, 36)}, {'name': 'Gents Toilet', 'kind': 'toilet', 'rect': (303, 229, 34, 39)},
         {'name': 'Board Room', 'kind': 'hall', 'rect': (385, 441, 124, 82)}, {'name': "Principal's Room", 'kind': 'office', 'rect': (427, 515, 82, 102)},
         {'name': 'Visitors Lobby', 'kind': 'hall', 'rect': (252, 520, 122, 58)}, {'name': "Director's Room", 'kind': 'office', 'rect': (252, 580, 86, 64)},
         {'name': 'Secretary Room', 'kind': 'office', 'rect': (342, 596, 36, 48)}, {'name': 'Parlour', 'kind': 'office', 'rect': (385, 590, 40, 60)},
         {'name': 'Strong Room', 'kind': 'utility', 'rect': (448, 611, 61, 39)}, {'name': 'Pantry', 'kind': 'utility', 'rect': (409, 551, 15, 36)}]},
      {'code': '2', 'label': 'First Floor', 'page': 4, 'corr': [[(200, 325), (480, 325)], [(480, 325), (490, 500)], [(490, 500), (320, 505)], [(480, 325), (505, 318)]]},
    ],
    'conn': [
      {'id': 'ADM-ST1', 'kind': 'stairs', 'name': 'Admin Block spiral stairs', 'at': (470, 300), 'door': (500, 322), 'floors': ['G', '1', '2']},
      {'id': 'ADM-ENT', 'kind': 'stairs', 'name': 'Admin main entrance steps', 'at': (160, 560), 'door': (165, 552), 'floors': ['G', '1']},
    ],
    'entrances': [(160, 562)],
  },
  'AB2': {
    'name': 'Academic Block II', 'short': 'AB-II', 'osm': 'bldg-ab2', 'pdf': SET2, 'crop': (240, 130, 700, 730), 'fit_page': 3,
    'floors': [
      {'code': 'G', 'label': 'Ground Floor', 'page': 1, 'corr': [[(370, 226), (575, 226)], [(471, 226), (471, 252)], [(471, 226), (471, 150)], [(471, 252), (340, 252)], [(340, 252), (340, 478)], [(272, 478), (340, 478)]],
       'rooms': [{'name': 'Library', 'kind': 'library', 'rect': (324, 241, 297, 232)}, {'name': 'Library (south hall)', 'kind': 'library', 'rect': (324, 487, 297, 219)}]},
      {'code': '1', 'label': 'Mezzanine', 'page': 2, 'corr': 'STD'},
      {'code': '2', 'label': 'First Floor', 'page': 3, 'corr': 'STD'},
      {'code': '3', 'label': 'Second Floor', 'page': 4, 'corr': [[(370, 205), (560, 205)], [(483, 205), (483, 705)], [(400, 471), (640, 471)]]},
      {'code': '4', 'label': 'Third Floor', 'page': 5, 'corr': 'STD'},
      {'code': '5', 'label': 'Fourth Floor', 'page': 6, 'corr': 'STD'},
      {'code': '6', 'label': 'Fifth Floor', 'page': 7, 'corr': [[(380, 225), (560, 225)], [(470, 225), (470, 255)]], 'rooms': [{'name': 'Auditorium', 'kind': 'hall', 'rect': (305, 245, 330, 470)}]},
    ],
    'std_corr': [[(370, 205), (560, 205)], [(462, 205), (462, 705)], [(285, 471), (640, 471)]],
    'conn': [
      {'id': 'AB2-ST1', 'kind': 'stairs', 'name': 'AB-II stairs (north)', 'at': (395, 180), 'door': (395, 205), 'floors': ['G', '1', '2', '3', '4', '5', '6']},
      {'id': 'AB2-L1', 'kind': 'lift', 'name': 'AB-II Lift 1', 'at': (515, 180), 'door': (515, 205), 'floors': ['G', '1', '2', '3', '4', '5', '6']},
      {'id': 'AB2-L2', 'kind': 'lift', 'name': 'AB-II Lift 2', 'at': (550, 180), 'door': (550, 205), 'floors': ['G', '1', '2', '3', '4', '5', '6']},
      {'id': 'AB2-ST2', 'kind': 'stairs', 'name': 'AB-II stairs (west)', 'at': (275, 440), 'door': (290, 465), 'floors': ['G', '1', '2', '4', '5']},
    ],
    'entrances': [(471, 148), (272, 478)],
  },
}
