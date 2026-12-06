# Hand-traced rooms for Academic Block I and the Administrative Block (sheet 1), read off 150-dpi gridded renders.
# Coordinates are given in image pixels and converted to page points here.
def P1(x, y): return (590 + x / 2.0833, 280 + y / 2.0833)        # AB-I lower ground render
def P3(x, y): return (590 + x / 1.5625, 280 + y / 1.5625)        # AB-I upper floors render (3/4 size)
def PA(x, y): return (30 + x / 2.0833, 90 + y / 2.0833)          # Admin Block renders

def R(conv, name, kind, x0, y0, x1, y1):
    a, b = conv(x0, y0), conv(x1, y1)
    return {'name': name, 'kind': kind, 'rect': (a[0], a[1], b[0] - a[0], b[1] - a[1])}
def C(conv, *pts): return [[conv(*pts[i]), conv(*pts[i + 1])] for i in range(len(pts) - 1)]

# link corridor between the two blocks (shared junction at J)
J = (662, 502)
LINK_AB1 = [[J, (803, 502)]]
LINK_ADM_LG = [[PA(935, 612), PA(1090, 612)], [PA(1090, 612), J]]
LINK_ADM_UG = [[PA(1000, 612), PA(1090, 612)], [PA(1090, 612), J]]

AB1_LG_ROOMS = [R(P1, *r) for r in [
    ('Store 1', 'utility', 1080, 80, 1197, 290), ('Store 2', 'utility', 1202, 80, 1318, 290),
    ('Tutorial Room', 'classroom', 622, 265, 1078, 505), ('Lab', 'lab', 1083, 297, 1490, 505),
    ('Toilets', 'toilet', 265, 505, 415, 760), ('Seminar Room', 'hall', 265, 765, 410, 955),
    ('Dept. Library', 'library', 1170, 510, 1312, 683), ("HOD's Office", 'office', 1170, 688, 1312, 1005),
    ('Staff Room 1', 'office', 1315, 960, 1420, 1060),
    ('Classroom 1', 'classroom', 80, 960, 355, 1195), ('Classroom 2', 'classroom', 500, 960, 742, 1195), ('Classroom 3', 'classroom', 265, 1195, 505, 1385),
    ('Electrical Room', 'utility', 950, 1045, 1160, 1100), ('Staff Room 2', 'office', 950, 1100, 1180, 1195), ('Staff Room 3', 'office', 1220, 1100, 1420, 1195),
    ('Staff Room 4', 'office', 1080, 1195, 1180, 1290), ('Staff Room 5', 'office', 1220, 1195, 1318, 1290),
    ('Staff Room 6', 'office', 1080, 1290, 1180, 1385), ('Staff Room 7', 'office', 1220, 1290, 1318, 1385)]]
AB1_LG_CORR = (C(P1, (415, 535), (1140, 535)) + C(P1, (445, 535), (445, 930)) + C(P1, (445, 930), (1140, 930)) + C(P1, (1140, 535), (1140, 930))
               + C(P1, (445, 535), (445, 458)) + C(P1, (445, 458), (560, 458)) + C(P1, (445, 930), (427, 1080)) + C(P1, (1140, 930), (1140, 1000), (1200, 1000), (1200, 1380))
               + C(P1, (1140, 930), (1170, 1060)) + [[P1(445, 458), (803, 502)]] + LINK_AB1
               + [[(972, 723), (972, 852)], [(1021, 723), (1021, 780)]])

AB1_UP_ROOMS = [R(P3, *r) for r in [
    ('Tutorial Room', 'classroom', 462, 195, 880, 380), ('Toilets', 'toilet', 200, 378, 310, 510), ('Seminar Room', 'hall', 200, 510, 305, 715),
    ('Classroom 1', 'classroom', 57, 718, 270, 897), ('Classroom 2', 'classroom', 375, 718, 555, 895), ('Classroom 3', 'classroom', 200, 895, 380, 1035),
    ('Electrical Room', 'utility', 715, 785, 818, 828), ('Staff Room 1', 'office', 715, 828, 880, 895),
    ('Staff Room 2', 'office', 990, 720, 1055, 795), ('Staff Room 3', 'office', 990, 795, 1110, 895)]]
AB1_UP_CORR = (C(P3, (310, 402), (860, 402)) + C(P3, (330, 402), (330, 695)) + C(P3, (330, 695), (980, 695)) + C(P3, (860, 402), (900, 372), (960, 372))
               + C(P3, (850, 402), (850, 695)) + C(P3, (980, 695), (980, 800)) + C(P3, (330, 695), (320, 800)) + C(P3, (330, 402), (330, 350))
               + [[(1021, 723), (1021, 785)]])

ADM_LG_ROOMS = [R(PA, *r) for r in [
    ('Storage Rooms', 'utility', 75, 395, 165, 665), ('Dining', 'hall', 75, 665, 165, 830),
    ('Office 1', 'office', 170, 395, 350, 575), ('Prerana Hall', 'hall', 170, 575, 350, 750),
    ('Ladies Toilet', 'toilet', 435, 312, 525, 395), ('Gents Toilet', 'toilet', 525, 312, 605, 400), ('Sports Office', 'office', 355, 400, 525, 487),
    ('Interview Room 1', 'office', 435, 575, 525, 665), ('Interview Room 2', 'office', 435, 665, 525, 750),
    ('Electrical Panel Room', 'utility', 410, 760, 520, 830), ('Storage Room', 'utility', 400, 830, 480, 905), ('Office 2', 'office', 525, 750, 605, 840),
    ('Office 3', 'office', 700, 665, 935, 750), ('Secretary Office 1', 'office', 700, 750, 935, 840), ('Office 4', 'office', 700, 840, 935, 925),
    ('Office 5', 'office', 700, 925, 935, 1015), ('Office 6', 'office', 700, 1015, 935, 1100), ('Office 7', 'office', 700, 1105, 935, 1185),
    ('Secretary Office 2', 'office', 435, 925, 605, 1105), ('Office 8', 'office', 435, 1105, 605, 1185)]]
ADM_LG_CORR = (C(PA, (392, 300), (392, 750)) + C(PA, (392, 530), (565, 530)) + C(PA, (565, 400), (565, 940), (650, 940)) + C(PA, (565, 612), (935, 612))
               + C(PA, (650, 612), (650, 1150)) + C(PA, (640, 265), (640, 612)) + C(PA, (392, 750), (450, 800)) + LINK_ADM_LG)

ADM_UG_ROOMS = [R(PA, *r) for r in [
    ('Office 1', 'office', 90, 290, 460, 540), ('Office 2', 'office', 90, 540, 370, 790),
    ('Staff Toilet', 'toilet', 465, 290, 555, 378), ('Gents Toilet', 'toilet', 555, 290, 640, 378),
    ('Board Room', 'hall', 760, 730, 1000, 905), ('Visitors Lobby', 'hall', 475, 905, 760, 1030),
    ("Director's Room", 'office', 515, 1030, 650, 1170), ('Secretary Room', 'office', 650, 1070, 740, 1170), ('Parlour', 'office', 740, 1070, 820, 1170),
    ('Pantry', 'utility', 790, 960, 820, 1030), ("Principal's Room", 'office', 825, 905, 1000, 1080),
    ('Strong Room', 'utility', 865, 1080, 980, 1170), ('Toilet', 'toilet', 825, 1080, 865, 1170)]]
ADM_UG_CORR = (C(PA, (430, 865), (560, 720), (650, 640), (650, 400)) + C(PA, (650, 640), (1000, 612)) + C(PA, (400, 640), (650, 640))
               + C(PA, (560, 720), (600, 905), (600, 970), (800, 970)) + LINK_ADM_UG)

ADM_1_ROOMS = [R(PA, *r) for r in [
    ('Interview Rooms 1', 'office', 310, 365, 440, 800), ('Interview Rooms 2', 'office', 440, 365, 620, 515),
    ('Interview Rooms 3', 'office', 800, 705, 935, 890), ('Interview Rooms 4', 'office', 530, 890, 935, 1035),
    ('Toilet 1', 'toilet', 620, 280, 710, 325), ('Toilet 2', 'toilet', 620, 325, 710, 370)]]
ADM_1_CORR = C(PA, (700, 330), (750, 330), (750, 580), (960, 560)) + C(PA, (750, 450), (625, 485)) + C(PA, (750, 580), (880, 660), (880, 705))

MANUAL = {
    'AB1': {'floors': {'G': (AB1_LG_ROOMS, AB1_LG_CORR), '1': (AB1_UP_ROOMS, AB1_UP_CORR), '2': (AB1_UP_ROOMS, AB1_UP_CORR), '3': (AB1_UP_ROOMS, AB1_UP_CORR)},
            'conn': [
                {'id': 'AB1-ST1', 'kind': 'stairs', 'name': 'AB-I stairs (lobby)', 'at': (858, 445), 'door': (858, 494), 'floors': ['G', '1', '2', '3']},
                {'id': 'AB1-ST2', 'kind': 'stairs', 'name': 'AB-I stairs (south)', 'at': (1021, 820), 'door': (1021, 782), 'floors': ['G', '1', '2', '3']}],
            'entrances': [(972, 852)]},
    'ADMIN': {'floors': {'G': (ADM_LG_ROOMS, ADM_LG_CORR), '1': (ADM_UG_ROOMS, ADM_UG_CORR), '2': (ADM_1_ROOMS, ADM_1_CORR)},
              'conn': [
                  {'id': 'ADM-ST1', 'kind': 'stairs', 'name': 'Admin Block spiral stairs', 'at': PA(900, 430), 'door': PA(960, 565), 'floors': ['G', '1', '2']},
                  {'id': 'ADM-ENT', 'kind': 'stairs', 'name': 'Admin main entrance steps', 'at': PA(330, 950), 'door': PA(430, 865), 'floors': ['G', '1']}],
              'entrances': [PA(430, 865), PA(640, 265)]},
}
